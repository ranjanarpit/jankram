import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import Office from '../models/Office.js';
import Department from '../models/Department.js';
import Service from '../models/Service.js';
import Sequence from '../models/Sequence.js';
import Token from '../models/Token.js';
import { HttpError, asyncHandler, isObjectId } from '../utils/errors.js';
import { addDays, hhmmToMin, isValidDate, minutesNow, todayStr } from '../utils/time.js';
import { env } from '../config/env.js';
import {
  bookToken,
  buildQueues,
  byPriority,
  cancelByTrackingId,
  getTokenView,
  lookupToken,
  rescheduleToken,
} from '../services/queueService.js';

const router = Router();

// Live numbers (stats, queues, availability) must never be served from a browser cache.
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const bookingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many token requests from this network. Please try again in a few minutes.' },
});
const lookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many lookups. Please try again in a few minutes.' },
});

/** Offices -> departments -> services, with live wait estimates for today. */
router.get(
  '/catalog',
  asyncHandler(async (req, res) => {
    const today = todayStr();
    const [offices, departments, services] = await Promise.all([
      Office.find({ active: true }).sort({ name: 1 }).lean(),
      Department.find({ active: true }).sort({ order: 1, name: 1 }).lean(),
      Service.find({ active: true }).sort({ order: 1, name: 1 }).lean(),
    ]);
    const seqs = await Sequence.find({ _id: { $in: services.map((s) => `${s._id}:${today}`) } }).lean();
    const issued = new Map(seqs.map((s) => [s._id.split(':')[0], s.seq]));
    const snapshots = new Map(
      await Promise.all(offices.map(async (o) => [String(o._id), (await buildQueues(o._id, today)).queues]))
    );

    const nowMin = minutesNow();
    res.json({
      today,
      maxDate: addDays(today, env.bookingWindowDays),
      offices: offices.map((o) => ({
        id: String(o._id),
        name: o.name,
        code: o.code,
        address: o.address,
        openTime: o.openTime,
        closeTime: o.closeTime,
        departments: departments
          .filter((d) => String(d.office) === String(o._id))
          .map((d) => ({
            id: String(d._id),
            name: d.name,
            services: services
              .filter((s) => String(s.department) === String(d._id))
              .map((s) => {
                const q = snapshots.get(String(o._id))?.[String(s._id)];
                return {
                  id: String(s._id),
                  name: s.name,
                  prefix: s.prefix,
                  avgDurationMin: s.avgDurationMin,
                  startTime: s.startTime,
                  endTime: s.endTime,
                  dailyTokenLimit: s.dailyTokenLimit,
                  remainingToday: Math.max(0, s.dailyTokenLimit - (issued.get(String(s._id)) || 0)),
                  openToday: nowMin < hhmmToMin(s.endTime),
                  waiting: q?.waiting.length ?? 0,
                  estWaitMin: q?.newTokenEtaMin ?? s.avgDurationMin,
                  activeCounters: q?.activeCounters ?? 0,
                  allowCancel: s.allowCancel,
                  allowReschedule: s.allowReschedule,
                };
              }),
          }))
          .filter((d) => d.services.length),
      })),
    });
  })
);

/** Remaining capacity of a service on a given date. */
router.get(
  '/availability',
  asyncHandler(async (req, res) => {
    const { serviceId, date } = req.query;
    if (!isObjectId(serviceId) || !isValidDate(date)) throw new HttpError(400, 'Choose a service and a valid date.');
    const service = await Service.findById(serviceId).lean();
    if (!service) throw new HttpError(404, 'Service not found.');
    const seq = await Sequence.findById(`${serviceId}:${date}`).lean();
    const issued = seq?.seq || 0;
    res.json({ date, issued, limit: service.dailyTokenLimit, remaining: Math.max(0, service.dailyTokenLimit - issued) });
  })
);

router.get(
  '/stats',
  asyncHandler(async (req, res) => {
    const date = todayStr();
    const rows = await Token.aggregate([{ $match: { date } }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
    const by = Object.fromEntries(rows.map((r) => [r._id, r.n]));
    // Tokens issued FOR today = today's queue (tokens dated today, whenever they were booked).
    const total = Object.values(by).reduce((a, b) => a + b, 0);
    res.json({
      tokensToday: total,
      served: by.completed || 0,
      waiting: by.waiting || 0,
      offices: await Office.countDocuments({ active: true }),
    });
  })
);

router.post(
  '/tokens',
  bookingLimiter,
  asyncHandler(async (req, res) => {
    const { serviceId, name, mobile, email, date } = req.body || {};
    if (!isObjectId(serviceId)) throw new HttpError(400, 'Select a service.');
    const view = await bookToken({ serviceId, name, mobile, email, date, source: 'online' });
    res.status(201).json(view);
  })
);

router.post(
  '/tokens/lookup',
  lookupLimiter,
  asyncHandler(async (req, res) => {
    const trackingId = await lookupToken(req.body?.code, req.body?.mobile);
    res.json({ trackingId });
  })
);

router.get(
  '/tokens/:trackingId',
  lookupLimiter,
  asyncHandler(async (req, res) => {
    res.json(await getTokenView(req.params.trackingId));
  })
);

router.post(
  '/tokens/:trackingId/cancel',
  lookupLimiter,
  asyncHandler(async (req, res) => {
    res.json(await cancelByTrackingId(req.params.trackingId));
  })
);

router.post(
  '/tokens/:trackingId/reschedule',
  lookupLimiter,
  asyncHandler(async (req, res) => {
    res.json(await rescheduleToken(req.params.trackingId, req.body?.date));
  })
);

/** Public display board for an office: now serving, next in line, recent calls. */
router.get(
  '/board/:officeId',
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.officeId)) throw new HttpError(400, 'Invalid office.');
    const office = await Office.findOne({ _id: req.params.officeId, active: true }).lean();
    if (!office) throw new HttpError(404, 'Office not found.');
    const date = todayStr();
    const { queues, counters, tokens } = await buildQueues(office._id, date);

    const serviceName = (id) => queues[String(id)]?.service.name || '';
    const waiting = Object.values(queues)
      .flatMap((q) => q.waiting)
      .sort(byPriority);

    const recent = await Token.find({
      office: office._id,
      date,
      calledAt: { $ne: null },
      status: { $in: ['called', 'in_progress', 'completed', 'skipped'] },
    })
      .sort({ calledAt: -1 })
      .limit(6)
      .populate('counter', 'name')
      .lean();

    res.json({
      office: { id: String(office._id), name: office.name, address: office.address },
      date,
      counters: counters.map((c) => {
        const t = tokens.find((x) => String(x.counter) === String(c._id) && x.status !== 'waiting');
        return {
          id: String(c._id),
          name: c.name,
          status: c.status,
          current: t ? { code: t.code, status: t.status, service: serviceName(t.service), priority: t.priority } : null,
        };
      }),
      next: waiting.slice(0, 10).map((t) => ({
        code: t.code,
        service: serviceName(t.service),
        priority: t.priority,
        etaMin: t.etaMin,
      })),
      waitingTotal: waiting.length,
      recent: recent.map((t) => ({
        code: t.code,
        counter: t.counter?.name || '',
        status: t.status,
        calledAt: t.calledAt,
      })),
    });
  })
);

export default router;