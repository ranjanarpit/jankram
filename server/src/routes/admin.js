import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { HttpError, asyncHandler, isObjectId } from '../utils/errors.js';
import { crudRouter } from './crud.js';
import Office from '../models/Office.js';
import Department from '../models/Department.js';
import Service from '../models/Service.js';
import Counter from '../models/Counter.js';
import User from '../models/User.js';
import Token from '../models/Token.js';
import { addDays, isValidDate, todayStr } from '../utils/time.js';
import { bookToken, cancelToken, afterQueueChange, setPriority } from '../services/queueService.js';
import { requeueToken } from '../services/counterService.js';
import { buildOverview, buildReport } from '../services/reportService.js';
import { emitQueueUpdate } from '../services/realtime.js';

const router = Router();
router.use(auth('admin'));

const idParam = (req) => {
  if (!isObjectId(req.params.id)) throw new HttpError(400, 'Invalid id.');
  return req.params.id;
};

/* ---------------- Master data ---------------- */

router.use(
  '/offices',
  crudRouter({
    Model: Office,
    fields: ['name', 'code', 'address', 'openTime', 'closeTime', 'active'],
    sort: { name: 1 },
    afterWrite: (doc) => emitQueueUpdate(doc._id),
  })
);

router.use(
  '/departments',
  crudRouter({
    Model: Department,
    fields: ['office', 'name', 'active'],
    filters: ['office'],
    populate: { path: 'office', select: 'name code' },
    sort: { name: 1 },
    prepare: async (data) => {
      if (data.office && !(await Office.exists({ _id: data.office }))) throw new HttpError(400, 'Selected office does not exist.');
      return data;
    },
  })
);

router.use(
  '/services',
  crudRouter({
    Model: Service,
    fields: [
      'office',
      'department',
      'name',
      'prefix',
      'avgDurationMin',
      'dailyTokenLimit',
      'startTime',
      'endTime',
      'allowCancel',
      'allowReschedule',
      'active',
    ],
    filters: ['office', 'department'],
    populate: [
      { path: 'office', select: 'name code' },
      { path: 'department', select: 'name' },
    ],
    sort: { name: 1 },
    prepare: async (data, body, existing) => {
      const officeId = data.office ?? existing?.office;
      const deptId = data.department ?? existing?.department;
      const dept = deptId ? await Department.findById(deptId).lean() : null;
      if (!dept || String(dept.office) !== String(officeId)) {
        throw new HttpError(400, 'The selected department does not belong to the selected office.');
      }
      return data;
    },
    afterWrite: (doc) => emitQueueUpdate(doc.office),
  })
);

router.use(
  '/counters',
  crudRouter({
    Model: Counter,
    fields: ['office', 'name', 'services', 'active'],
    filters: ['office'],
    populate: [
      { path: 'office', select: 'name code' },
      { path: 'services', select: 'name prefix' },
    ],
    sort: { name: 1 },
    prepare: async (data, body, existing) => {
      if (Array.isArray(data.services)) {
        const officeId = data.office ?? existing?.office;
        const services = await Service.find({ _id: { $in: data.services.filter(isObjectId) } }).select('office').lean();
        if (services.some((s) => String(s.office) !== String(officeId))) {
          throw new HttpError(400, 'A counter can only handle services of its own office.');
        }
        data.services = services.map((s) => s._id);
      }
      return data;
    },
    afterWrite: (doc) => emitQueueUpdate(doc.office),
  })
);

router.use(
  '/users',
  crudRouter({
    Model: User,
    fields: ['name', 'email', 'role', 'office', 'counter', 'active'],
    filters: ['office', 'role'],
    scope: { role: { $ne: 'owner' } }, // the owner account is invisible to admins and cannot be edited by them
    populate: [
      { path: 'office', select: 'name code' },
      { path: 'counter', select: 'name' },
    ],
    sort: { name: 1 },
    prepare: async (data, body, existing) => {
      const password = typeof body.password === 'string' ? body.password : '';
      if (!existing && password.length < 8) throw new HttpError(400, 'Set a password of at least 8 characters.');
      if (password) {
        if (password.length < 8) throw new HttpError(400, 'The password must be at least 8 characters long.');
        data.passwordHash = await User.hashPassword(password);
      }
      // New password or email on an existing account: end that user's current sessions.
      if (existing && (password || (data.email && data.email !== existing.email))) {
        data.tokenVersion = (existing.tokenVersion || 0) + 1;
        data.credentialsChangedAt = new Date();
      }
      const role = data.role ?? existing?.role ?? 'staff';
      if (!['admin', 'staff'].includes(role)) throw new HttpError(400, 'Choose a role: admin or staff.');
      if (role === 'admin') {
        data.office = null;
        data.counter = null;
      } else if (data.counter) {
        const counter = await Counter.findById(data.counter).select('office').lean();
        const officeId = data.office ?? existing?.office;
        if (!counter || (officeId && String(counter.office) !== String(officeId))) {
          throw new HttpError(400, 'The selected counter does not belong to the selected office.');
        }
        data.office = counter.office;
      }
      for (const key of ['office', 'counter']) if (data[key] === '') data[key] = null;
      return data;
    },
  })
);

/* ---------------- Live overview & token handling ---------------- */

router.get(
  '/overview',
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.query.officeId)) throw new HttpError(400, 'Select an office.');
    res.json(await buildOverview(req.query.officeId));
  })
);

/** Issue a priority token on behalf of a citizen (senior citizen, differently-abled, emergency ...). */
router.post(
  '/tokens/priority',
  asyncHandler(async (req, res) => {
    const { serviceId, name, mobile, email, reason, date } = req.body || {};
    if (!isObjectId(serviceId)) throw new HttpError(400, 'Select a service.');
    const view = await bookToken({
      serviceId,
      name,
      mobile,
      email,
      date,
      priority: true,
      priorityReason: reason || 'Priority',
      source: 'admin',
    });
    res.status(201).json(view);
  })
);

router.patch(
  '/tokens/:id/priority',
  asyncHandler(async (req, res) => {
    await setPriority(idParam(req), Boolean(req.body?.priority), req.body?.reason);
    res.json({ ok: true });
  })
);

router.post(
  '/tokens/:id/cancel',
  asyncHandler(async (req, res) => {
    const token = await Token.findById(idParam(req));
    if (!token) throw new HttpError(404, 'Token not found.');
    await cancelToken(token, 'admin');
    res.json({ ok: true });
  })
);

router.post(
  '/tokens/:id/requeue',
  asyncHandler(async (req, res) => {
    await requeueToken(idParam(req));
    res.json({ ok: true });
  })
);

/** Close a counter that was left open (e.g. staff forgot to sign out). */
router.post(
  '/counters/:id/force-close',
  asyncHandler(async (req, res) => {
    const counter = await Counter.findById(idParam(req));
    if (!counter) throw new HttpError(404, 'Counter not found.');
    if (counter.currentToken) throw new HttpError(409, 'The counter is serving a token. Cancel or complete it first.');
    counter.status = 'closed';
    await counter.save();
    await afterQueueChange(counter.office, todayStr());
    res.json({ ok: true });
  })
);

/* ---------------- Reports ---------------- */

router.get(
  '/reports',
  asyncHandler(async (req, res) => {
    const today = todayStr();
    const from = req.query.from || addDays(today, -6);
    const to = req.query.to || today;
    if (!isValidDate(from) || !isValidDate(to) || from > to) throw new HttpError(400, 'Choose a valid date range.');
    if (req.query.officeId && !isObjectId(req.query.officeId)) throw new HttpError(400, 'Invalid office.');
    res.json(
      await buildReport({
        officeId: req.query.officeId || null,
        from,
        to,
        baselineMin: req.query.baseline,
      })
    );
  })
);

export default router;