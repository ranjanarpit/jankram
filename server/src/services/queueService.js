import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import Office from '../models/Office.js';
import Service from '../models/Service.js';
import Counter from '../models/Counter.js';
import Token from '../models/Token.js';
import Sequence from '../models/Sequence.js';
import Notification from '../models/Notification.js';
import { HttpError } from '../utils/errors.js';
import { addDays, dateLabel, hhmmToMin, isValidDate, minutesNow, todayStr, zonedDate } from '../utils/time.js';
import { maskEmail, maskMobile, validateCitizen } from '../utils/validate.js';
import { notify } from './notifier.js';
import { emitQueueUpdate } from './realtime.js';

export const ACTIVE_STATUSES = ['waiting', 'called', 'in_progress'];
const PRIOR_WEIGHT = 3; // how many "virtual" observations the configured service duration counts for

export const toId = (v) => new mongoose.Types.ObjectId(String(v?._id ?? v));
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Queue order: priority tokens first, then first-come-first-served. */
export const byPriority = (a, b) =>
  Number(b.priority) - Number(a.priority) || new Date(a.queuedAt) - new Date(b.queuedAt) || a.seq - b.seq;

/* ------------------------------------------------------------------ */
/* Token allocation                                                    */
/* ------------------------------------------------------------------ */

/**
 * Conflict-free allocation of the next token number for a service on a date.
 * A single atomic findOneAndUpdate both enforces the daily limit and increments the counter,
 * so concurrent requests can never receive the same number or exceed the limit.
 */
async function allocateSequence(service, date) {
  const limit = service.dailyTokenLimit;
  if (!(limit > 0)) throw new HttpError(409, 'This service is not accepting tokens.');
  try {
    const doc = await Sequence.findOneAndUpdate(
      { _id: `${service._id}:${date}`, seq: { $lt: limit } },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );
    return doc.seq;
  } catch (err) {
    // Filter no longer matches (limit reached) -> upsert tries to insert a duplicate _id.
    if (err.code === 11000) {
      throw new HttpError(409, 'The daily token limit for this service has been reached for the selected date.');
    }
    throw err;
  }
}

export const makeCode = (service, seq) => `${service.prefix}-${String(seq).padStart(3, '0')}`;

function assertBookableDate(service, date, { allowAfterHours = false } = {}) {
  const today = todayStr();
  if (!isValidDate(date)) throw new HttpError(400, 'Choose a valid booking date.');
  if (date < today) throw new HttpError(400, 'You cannot book a token for a past date.');
  if (date > addDays(today, env.bookingWindowDays)) {
    throw new HttpError(400, `Tokens can be booked up to ${env.bookingWindowDays} days in advance.`);
  }
  if (date === today && !allowAfterHours && minutesNow() >= hhmmToMin(service.endTime)) {
    throw new HttpError(409, `Token booking for this service closed today at ${service.endTime}. Please choose a later date.`);
  }
}

/** Create a token, notify the citizen and broadcast the queue change. Returns the public token view. */
export async function bookToken({ serviceId, name, mobile, email, date, priority = false, priorityReason = '', source = 'online' }) {
  const citizen = validateCitizen({ name, mobile, email });
  const service = await Service.findById(serviceId).lean();
  if (!service || !service.active) throw new HttpError(404, 'This service is not available.');
  const office = await Office.findById(service.office).lean();
  if (!office || !office.active) throw new HttpError(404, 'This office is not available.');

  const today = todayStr();
  const bookingDate = date || today;
  assertBookableDate(service, bookingDate, { allowAfterHours: source === 'admin' });

  if (source === 'online') {
    const existing = await Token.countDocuments({
      service: service._id,
      date: bookingDate,
      mobile: citizen.mobile,
      status: { $in: ACTIVE_STATUSES },
    });
    if (existing > 0) {
      throw new HttpError(409, 'This mobile number already has an active token for this service on the selected date.');
    }
  }

  const seq = await allocateSequence(service, bookingDate);
  const now = new Date();
  const serviceStart = zonedDate(bookingDate, service.startTime);
  const token = await Token.create({
    office: service.office,
    department: service.department,
    service: service._id,
    code: makeCode(service, seq),
    seq,
    date: bookingDate,
    trackingId: crypto.randomBytes(9).toString('base64url'),
    ...citizen,
    priority: Boolean(priority),
    priorityReason: priority ? String(priorityReason || '').slice(0, 120) : '',
    source,
    createdAt: now,
    queuedAt: serviceStart > now ? serviceStart : now,
  });

  const view = await getTokenView(token.trackingId);
  await notify('confirmation', token, {
    serviceName: service.name,
    officeName: office.name,
    dateLabel: dateLabel(bookingDate),
    etaMin: view.etaMin,
  });
  await afterQueueChange(service.office, bookingDate);
  return view;
}

/* ------------------------------------------------------------------ */
/* Queue snapshot + wait-time prediction                               */
/* ------------------------------------------------------------------ */

async function observedDurations(officeId) {
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  return Token.aggregate([
    {
      $match: {
        office: toId(officeId),
        status: 'completed',
        startedAt: { $gte: since },
        completedAt: { $ne: null },
      },
    },
    { $group: { _id: '$service', avgMs: { $avg: { $subtract: ['$completedAt', '$startedAt'] } }, n: { $sum: 1 } } },
  ]);
}

/**
 * Builds an in-memory picture of an office's queues for one date.
 *
 * Wait-time prediction (per service):
 *   avg      = blend of the configured average duration and the observed duration of recently
 *              completed tokens (the more history, the more the observed value counts),
 *   counters = open counters that handle the service (a paused or closed counter does not help),
 *   eta      = ceil(position x avg / max(1, counters))
 * Each waiting token receives `position` (1 = next) and `etaMin`.
 */
export async function buildQueues(officeId, date) {
  const oid = toId(officeId);
  const [tokens, counters, services, observed] = await Promise.all([
    Token.find({ office: oid, date, status: { $in: ACTIVE_STATUSES } }).lean(),
    Counter.find({ office: oid, active: true }).lean(),
    Service.find({ office: oid, active: true }).lean(),
    observedDurations(oid),
  ]);
  const observedMap = new Map(observed.map((r) => [String(r._id), r]));

  const queues = {};
  for (const service of services) {
    const sid = String(service._id);
    const obs = observedMap.get(sid);
    let avg = service.avgDurationMin;
    if (obs) {
      const n = Math.min(obs.n, 30);
      const observedMin = clamp(obs.avgMs / 60000, service.avgDurationMin * 0.25, service.avgDurationMin * 4);
      avg = (service.avgDurationMin * PRIOR_WEIGHT + observedMin * n) / (PRIOR_WEIGHT + n);
    }
    const activeCounters = counters.filter(
      (c) => c.status === 'open' && c.services.some((x) => String(x) === sid)
    ).length;
    const divisor = Math.max(1, activeCounters);

    const mine = tokens.filter((t) => String(t.service) === sid);
    const waiting = mine.filter((t) => t.status === 'waiting').sort(byPriority);
    const serving = mine.filter((t) => t.status !== 'waiting');
    waiting.forEach((t, i) => {
      t.position = i + 1;
      t.etaMin = Math.max(1, Math.ceil(((i + 1) * avg) / divisor));
    });

    queues[sid] = {
      service,
      avgMin: Math.round(avg * 10) / 10,
      activeCounters,
      noCounter: activeCounters === 0,
      waiting,
      serving,
      newTokenEtaMin: Math.max(1, Math.ceil(((waiting.length + 1) * avg) / divisor)),
    };
  }
  return { queues, counters, services, tokens };
}

/* ------------------------------------------------------------------ */
/* Public view of a token                                              */
/* ------------------------------------------------------------------ */

export async function getTokenView(trackingId) {
  const token = await Token.findOne({ trackingId: String(trackingId) })
    .populate('office', 'name address')
    .populate('department', 'name')
    .populate('service', 'name prefix allowCancel allowReschedule')
    .populate('counter', 'name')
    .lean();
  if (!token) throw new HttpError(404, 'Token not found. Please check the link or the token details.');

  const today = todayStr();
  const isToday = token.date === today;
  let position = null;
  let etaMin = null;
  let noCounter = false;
  let nowServing = [];

  if (token.status === 'waiting') {
    const { queues, counters } = await buildQueues(token.office._id, token.date);
    const q = queues[String(token.service._id)];
    const me = q?.waiting.find((t) => String(t._id) === String(token._id));
    if (me) {
      position = me.position;
      if (isToday) etaMin = me.etaMin;
      noCounter = isToday && q.noCounter;
    }
    if (isToday && q) {
      const names = new Map(counters.map((c) => [String(c._id), c.name]));
      nowServing = q.serving.map((t) => ({ code: t.code, counter: names.get(String(t.counter)) || '' }));
    }
  }

  const notifications = await Notification.find({ token: token._id }).sort({ createdAt: -1 }).limit(20).lean();
  const today0 = todayStr();

  return {
    trackingId: token.trackingId,
    code: token.code,
    status: token.status,
    priority: token.priority,
    date: token.date,
    isToday,
    bookedAt: token.createdAt,
    calledAt: token.calledAt,
    startedAt: token.startedAt,
    completedAt: token.completedAt,
    name: token.name,
    mobile: maskMobile(token.mobile),
    email: maskEmail(token.email),
    office: { id: String(token.office._id), name: token.office.name, address: token.office.address },
    department: token.department?.name || '',
    service: { id: String(token.service._id), name: token.service.name },
    counter: token.counter ? { id: String(token.counter._id), name: token.counter.name } : null,
    position,
    ahead: position != null ? position - 1 : null,
    etaMin,
    noCounter,
    nowServing,
    canCancel: token.status === 'waiting' && token.service.allowCancel,
    canReschedule: token.status === 'waiting' && token.service.allowReschedule,
    bookingWindow: { min: today0, max: addDays(today0, env.bookingWindowDays) },
    notifications: notifications.map((n) => ({
      type: n.type,
      channel: n.channel,
      message: n.message,
      status: n.status,
      at: n.createdAt,
    })),
  };
}

/** Resolve a citizen's token from the token number + mobile number (no login required). */
export async function lookupToken(code, mobile) {
  const cleanCode = String(code || '').trim().toUpperCase();
  const cleanMobile = String(mobile || '').replace(/[\s\-()]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, '');
  if (!cleanCode || !cleanMobile) throw new HttpError(400, 'Enter both the token number and the mobile number.');
  const token = await Token.findOne({ code: cleanCode, mobile: cleanMobile, date: { $gte: addDays(todayStr(), -1) } })
    .sort({ date: -1, createdAt: -1 })
    .select('trackingId')
    .lean();
  if (!token) throw new HttpError(404, 'No recent token matches those details.');
  return token.trackingId;
}

/* ------------------------------------------------------------------ */
/* Cancel / reschedule / priority                                      */
/* ------------------------------------------------------------------ */

async function notifyContext(token) {
  const [service, office] = await Promise.all([
    Service.findById(token.service).select('name').lean(),
    Office.findById(token.office).select('name').lean(),
  ]);
  return { serviceName: service?.name || '', officeName: office?.name || '', dateLabel: dateLabel(token.date) };
}

/** Free a counter that was holding a token. Safe to call repeatedly. */
export async function releaseCounter(token) {
  if (token.counter) {
    await Counter.updateOne({ _id: token.counter._id ?? token.counter, currentToken: token._id }, { $set: { currentToken: null } });
  }
}

/** by = 'citizen' (needs waiting + allowCancel) or 'admin' (waiting or called). */
export async function cancelToken(token, by) {
  if (by === 'citizen') {
    const service = await Service.findById(token.service).select('allowCancel').lean();
    if (!service?.allowCancel) throw new HttpError(403, 'Cancellation is not allowed for this service.');
  }
  const allowed = by === 'admin' ? ['waiting', 'called'] : ['waiting'];
  const updated = await Token.findOneAndUpdate(
    { _id: token._id, status: { $in: allowed } },
    { $set: { status: 'cancelled', cancelledAt: new Date() } },
    { new: true }
  );
  if (!updated) throw new HttpError(409, 'This token can no longer be cancelled.');
  await releaseCounter(updated);
  await notify('cancelled', updated, await notifyContext(updated));
  await afterQueueChange(updated.office, updated.date);
  return updated;
}

export async function cancelByTrackingId(trackingId) {
  const token = await Token.findOne({ trackingId: String(trackingId) });
  if (!token) throw new HttpError(404, 'Token not found.');
  await cancelToken(token, 'citizen');
  return getTokenView(trackingId);
}

export async function rescheduleToken(trackingId, newDate) {
  const token = await Token.findOne({ trackingId: String(trackingId) }).lean();
  if (!token) throw new HttpError(404, 'Token not found.');
  const service = await Service.findById(token.service).lean();
  if (!service.allowReschedule) throw new HttpError(403, 'Rescheduling is not allowed for this service.');
  if (token.status !== 'waiting') throw new HttpError(409, 'Only a waiting token can be rescheduled.');
  if (newDate === token.date) throw new HttpError(400, 'Choose a different date to reschedule.');
  assertBookableDate(service, newDate);

  const clash = await Token.countDocuments({
    service: service._id,
    date: newDate,
    mobile: token.mobile,
    status: { $in: ACTIVE_STATUSES },
  });
  if (clash > 0) throw new HttpError(409, 'You already have an active token for this service on that date.');

  const seq = await allocateSequence(service, newDate);
  const now = new Date();
  const serviceStart = zonedDate(newDate, service.startTime);
  const updated = await Token.findOneAndUpdate(
    { _id: token._id, status: 'waiting' },
    {
      $set: {
        date: newDate,
        seq,
        code: makeCode(service, seq),
        queuedAt: serviceStart > now ? serviceStart : now,
        'notified.approaching': false,
        'notified.delay': false,
        'notified.called': false,
      },
    },
    { new: true }
  );
  if (!updated) throw new HttpError(409, 'This token can no longer be rescheduled.');

  await notify('rescheduled', updated, await notifyContext(updated));
  await afterQueueChange(updated.office, token.date);
  await afterQueueChange(updated.office, newDate);
  return getTokenView(trackingId);
}

export async function setPriority(tokenId, priority, reason) {
  const updated = await Token.findOneAndUpdate(
    { _id: tokenId, status: 'waiting' },
    { $set: { priority: Boolean(priority), priorityReason: priority ? String(reason || '').slice(0, 120) : '' } },
    { new: true }
  );
  if (!updated) throw new HttpError(409, 'Only a waiting token can change priority.');
  await afterQueueChange(updated.office, updated.date);
  return updated;
}

/* ------------------------------------------------------------------ */
/* Change fan-out: realtime + "approaching" notifications              */
/* ------------------------------------------------------------------ */

export async function afterQueueChange(officeId, date) {
  emitQueueUpdate(officeId);
  if (date !== todayStr()) return;
  try {
    await notifyApproaching(officeId, date);
  } catch (err) {
    console.error('Approaching-turn notifications failed:', err.message);
  }
}

async function notifyApproaching(officeId, date) {
  const { queues } = await buildQueues(officeId, date);
  const due = [];
  for (const q of Object.values(queues)) {
    for (const t of q.waiting) {
      if (t.position <= env.approachThreshold && !t.notified?.approaching) due.push({ t, q });
    }
  }
  if (!due.length) return;
  const office = await Office.findById(officeId).select('name').lean();
  for (const { t, q } of due) {
    // Atomic flag flip so a token is never notified twice, even with overlapping updates.
    const claimed = await Token.findOneAndUpdate(
      { _id: t._id, status: 'waiting', 'notified.approaching': { $ne: true } },
      { $set: { 'notified.approaching': true } },
      { new: true }
    );
    if (!claimed) continue;
    await notify('approaching', claimed, {
      ahead: t.position - 1,
      etaMin: q.noCounter ? null : t.etaMin,
      officeName: office?.name || '',
      serviceName: q.service.name,
    });
  }
}

/** Tell the first few waiting citizens when a service has no open counter ("delay" notification). */
export async function notifyDelays(officeId, serviceIds) {
  const date = todayStr();
  const { queues } = await buildQueues(officeId, date);
  const office = await Office.findById(officeId).select('name').lean();
  for (const sid of serviceIds) {
    const q = queues[String(sid)];
    if (!q || q.activeCounters > 0) continue;
    for (const t of q.waiting.slice(0, 5)) {
      const claimed = await Token.findOneAndUpdate(
        { _id: t._id, status: 'waiting', 'notified.delay': { $ne: true } },
        { $set: { 'notified.delay': true } },
        { new: true }
      );
      if (claimed) await notify('delay', claimed, { serviceName: q.service.name, officeName: office?.name || '' });
    }
  }
}

/* ------------------------------------------------------------------ */
/* Housekeeping                                                        */
/* ------------------------------------------------------------------ */

/** Tokens left open from a previous day are closed as "expired" and their counters released. */
export async function sweepExpired() {
  const today = todayStr();
  const stale = await Token.find({ date: { $lt: today }, status: { $in: ACTIVE_STATUSES } }).select('_id').lean();
  if (!stale.length) return 0;
  const ids = stale.map((t) => t._id);
  await Token.updateMany({ _id: { $in: ids } }, { $set: { status: 'expired' } });
  await Counter.updateMany({ currentToken: { $in: ids } }, { $set: { currentToken: null } });
  return ids.length;
}
