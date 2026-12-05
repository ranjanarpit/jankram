import Counter from '../models/Counter.js';
import Token from '../models/Token.js';
import Office from '../models/Office.js';
import Service from '../models/Service.js';
import { HttpError } from '../utils/errors.js';
import { dateLabel, todayStr } from '../utils/time.js';
import { maskMobile } from '../utils/validate.js';
import { notify } from './notifier.js';
import { emitRecall } from './realtime.js';
import { afterQueueChange, buildQueues, byPriority, notifyDelays, releaseCounter } from './queueService.js';

/* Staff-side operations. Every state change is a conditional update on the token
 * (e.g. "only if still waiting"), so two counters can never serve the same token. */

async function requireCounter(user) {
  if (!user.counter) throw new HttpError(400, 'No counter is assigned to your account. Please contact the administrator.');
  const counter = await Counter.findById(user.counter).lean();
  if (!counter || !counter.active) throw new HttpError(400, 'Your assigned counter is not active. Please contact the administrator.');
  return counter;
}

const minutesBetween = (a, b) => (a && b ? Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000)) : null);

export async function getStaffDashboard(user) {
  const counter = await requireCounter(user);
  const [office, services] = await Promise.all([
    Office.findById(counter.office).select('name').lean(),
    Service.find({ _id: { $in: counter.services } }).select('name prefix').lean(),
  ]);
  const serviceMap = new Map(services.map((s) => [String(s._id), s]));
  const date = todayStr();

  const { queues } = await buildQueues(counter.office, date);
  const waiting = services
    .flatMap((s) => queues[String(s._id)]?.waiting || [])
    .sort(byPriority)
    .map((t, i) => ({
      id: String(t._id),
      code: t.code,
      service: serviceMap.get(String(t.service))?.name || '',
      priority: t.priority,
      priorityReason: t.priorityReason,
      queuePos: i + 1,
      waitedMin: minutesBetween(t.queuedAt, new Date()) ?? 0,
    }));

  let current = null;
  if (counter.currentToken) {
    const t = await Token.findById(counter.currentToken).lean();
    if (t && ['called', 'in_progress'].includes(t.status)) {
      current = {
        id: String(t._id),
        code: t.code,
        status: t.status,
        name: t.name,
        mobile: maskMobile(t.mobile),
        service: serviceMap.get(String(t.service))?.name || '',
        priority: t.priority,
        priorityReason: t.priorityReason,
        calledAt: t.calledAt,
        startedAt: t.startedAt,
        waitedMin: minutesBetween(t.queuedAt, t.calledAt),
        recalls: t.recalls,
      };
    }
  }

  const skipped = await Token.find({
    office: counter.office,
    date,
    status: 'skipped',
    service: { $in: counter.services },
  })
    .sort({ skippedAt: -1 })
    .limit(20)
    .lean();

  const doneToday = await Token.find({ counter: counter._id, date, status: 'completed' })
    .select('startedAt completedAt')
    .lean();
  const durations = doneToday.map((t) => minutesBetween(t.startedAt, t.completedAt)).filter((n) => n != null);
  const skippedHere = await Token.countDocuments({ counter: counter._id, date, status: 'skipped' });

  return {
    counter: {
      id: String(counter._id),
      name: counter.name,
      status: counter.status,
      office: { id: String(counter.office), name: office?.name || '' },
      services: services.map((s) => ({ id: String(s._id), name: s.name, prefix: s.prefix })),
    },
    current,
    waiting: waiting.slice(0, 50),
    waitingTotal: waiting.length,
    skipped: skipped.map((t) => ({
      id: String(t._id),
      code: t.code,
      service: serviceMap.get(String(t.service))?.name || '',
      skippedAt: t.skippedAt,
    })),
    stats: {
      served: doneToday.length,
      skipped: skippedHere,
      avgServiceMin: durations.length ? Math.round((durations.reduce((a, b) => a + b, 0) / durations.length) * 10) / 10 : null,
    },
  };
}

export async function setCounterStatus(user, action) {
  const counter = await requireCounter(user);
  const rules = {
    open: { from: ['closed'], to: 'open', error: 'The counter is already open.' },
    resume: { from: ['paused'], to: 'open', error: 'The counter is not paused.' },
    pause: { from: ['open'], to: 'paused', error: 'Only an open counter can be paused.' },
    close: { from: ['open', 'paused'], to: 'closed', error: 'The counter is already closed.' },
  };
  const rule = rules[action];
  if (!rule) throw new HttpError(400, 'Unknown counter action.');
  if (!rule.from.includes(counter.status)) throw new HttpError(409, rule.error);
  if (action === 'close' && counter.currentToken) {
    throw new HttpError(409, 'Complete or skip the current token before closing the counter.');
  }

  await Counter.updateOne({ _id: counter._id, status: counter.status }, { $set: { status: rule.to } });
  await afterQueueChange(counter.office, todayStr());
  if (action === 'pause' || action === 'close') await notifyDelays(counter.office, counter.services);
  if (action === 'resume' || action === 'open') {
    // Citizens may be told about a new delay again later, so re-arm the flag for this counter's services.
    await Token.updateMany(
      { office: counter.office, date: todayStr(), status: 'waiting', service: { $in: counter.services } },
      { $set: { 'notified.delay': false } }
    );
  }
  return getStaffDashboard(user);
}

export async function callNext(user) {
  const counter = await requireCounter(user);
  if (counter.status === 'closed') throw new HttpError(409, 'Open the counter before calling tokens.');
  if (counter.status === 'paused') throw new HttpError(409, 'The counter is paused. Resume it to call the next token.');
  if (counter.currentToken) throw new HttpError(409, 'Complete or skip the current token before calling the next one.');

  const date = todayStr();
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const [candidate] = await Token.find({
      office: counter.office,
      date,
      status: 'waiting',
      service: { $in: counter.services },
    })
      .sort({ priority: -1, queuedAt: 1, seq: 1 })
      .limit(1)
      .lean();
    if (!candidate) throw new HttpError(404, 'No tokens are waiting for your services.');

    // 1) claim the token (fails if another counter got there first -> try the next candidate)
    const claimed = await Token.findOneAndUpdate(
      { _id: candidate._id, status: 'waiting' },
      { $set: { status: 'called', counter: counter._id, calledAt: new Date(), 'notified.called': true } },
      { new: true }
    );
    if (!claimed) continue;

    // 2) bind it to this counter (fails on a double-click -> put the token back)
    const bound = await Counter.findOneAndUpdate(
      { _id: counter._id, currentToken: null },
      { $set: { currentToken: claimed._id } }
    );
    if (!bound) {
      await Token.updateOne(
        { _id: claimed._id, status: 'called' },
        { $set: { status: 'waiting', counter: null, calledAt: null, 'notified.called': false } }
      );
      throw new HttpError(409, 'Complete or skip the current token before calling the next one.');
    }

    const [office, service] = await Promise.all([
      Office.findById(claimed.office).select('name').lean(),
      Service.findById(claimed.service).select('name').lean(),
    ]);
    await notify('called', claimed, {
      counterName: counter.name,
      officeName: office?.name || '',
      serviceName: service?.name || '',
      dateLabel: dateLabel(claimed.date),
    });
    await afterQueueChange(claimed.office, claimed.date);
    return getStaffDashboard(user);
  }
  throw new HttpError(409, 'The queue changed while calling. Please try again.');
}

async function ownToken(user, tokenId, statuses) {
  const counter = await requireCounter(user);
  const token = await Token.findOne({ _id: tokenId, counter: counter._id, status: { $in: statuses } }).lean();
  if (!token) throw new HttpError(409, 'That token is not currently at your counter.');
  return { counter, token };
}

export async function startToken(user, tokenId) {
  const { token } = await ownToken(user, tokenId, ['called']);
  const updated = await Token.findOneAndUpdate(
    { _id: token._id, status: 'called' },
    { $set: { status: 'in_progress', startedAt: new Date() } },
    { new: true }
  );
  if (!updated) throw new HttpError(409, 'That token is no longer in the "called" state.');
  await afterQueueChange(updated.office, updated.date);
  return getStaffDashboard(user);
}

export async function completeToken(user, tokenId) {
  const { token } = await ownToken(user, tokenId, ['called', 'in_progress']);
  const now = new Date();
  const updated = await Token.findOneAndUpdate(
    { _id: token._id, status: { $in: ['called', 'in_progress'] } },
    { $set: { status: 'completed', completedAt: now, startedAt: token.startedAt || token.calledAt || now } },
    { new: true }
  );
  if (!updated) throw new HttpError(409, 'That token has already been closed.');
  await releaseCounter(updated);
  await afterQueueChange(updated.office, updated.date);
  return getStaffDashboard(user);
}

export async function skipToken(user, tokenId) {
  const { token } = await ownToken(user, tokenId, ['called', 'in_progress']);
  const updated = await Token.findOneAndUpdate(
    { _id: token._id, status: { $in: ['called', 'in_progress'] } },
    { $set: { status: 'skipped', skippedAt: new Date() } },
    { new: true }
  );
  if (!updated) throw new HttpError(409, 'That token has already been closed.');
  await releaseCounter(updated);
  const [office, service] = await Promise.all([
    Office.findById(updated.office).select('name').lean(),
    Service.findById(updated.service).select('name').lean(),
  ]);
  await notify('skipped', updated, { officeName: office?.name || '', serviceName: service?.name || '' });
  await afterQueueChange(updated.office, updated.date);
  return getStaffDashboard(user);
}

/** Re-announce the token currently called at this counter (e.g. the citizen did not respond). */
export async function recallToken(user, tokenId) {
  const { counter, token } = await ownToken(user, tokenId, ['called']);
  await Token.updateOne({ _id: token._id }, { $inc: { recalls: 1 } });
  emitRecall(counter.office, { code: token.code, counter: counter.name });
  const office = await Office.findById(counter.office).select('name').lean();
  await notify('called', token, { counterName: counter.name, officeName: office?.name || '' });
  await afterQueueChange(counter.office, token.date);
  return getStaffDashboard(user);
}

/** Put a skipped token back at the end of the line. Used by staff and admins. */
export async function requeueToken(tokenId, { officeId } = {}) {
  const filter = { _id: tokenId, status: 'skipped' };
  if (officeId) filter.office = officeId;
  const updated = await Token.findOneAndUpdate(
    filter,
    {
      $set: {
        status: 'waiting',
        counter: null,
        queuedAt: new Date(),
        calledAt: null,
        startedAt: null,
        skippedAt: null,
        'notified.called': false,
        'notified.approaching': false,
        'notified.delay': false,
      },
    },
    { new: true }
  );
  if (!updated) throw new HttpError(409, 'Only a skipped token can be put back in the queue.');
  await afterQueueChange(updated.office, updated.date);
  return updated;
}
