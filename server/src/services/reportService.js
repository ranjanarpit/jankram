import Token from '../models/Token.js';
import Counter from '../models/Counter.js';
import Service from '../models/Service.js';
import Sequence from '../models/Sequence.js';
import { env } from '../config/env.js';
import { toId, buildQueues } from './queueService.js';
import { todayStr } from '../utils/time.js';
import Office from '../models/Office.js';
import User from '../models/User.js';

const toMin = (ms) => (ms == null ? null : Math.round((ms / 60000) * 10) / 10);
const isDate = (field) => ({ $eq: [{ $type: field }, 'date'] });
const waitMs = { $cond: [isDate('$calledAt'), { $max: [0, { $subtract: ['$calledAt', '$queuedAt'] }] }, null] };
const serviceMs = { $cond: [{ $eq: ['$status', 'completed'] }, { $subtract: ['$completedAt', '$startedAt'] }, null] };
const countIf = (status) => ({ $sum: { $cond: [{ $eq: ['$status', status] }, 1, 0] } });

/** Queue performance report for a date range (inclusive), optionally for a single office. */
export async function buildReport({ officeId, from, to, baselineMin }) {
  const match = { date: { $gte: from, $lte: to } };
  if (officeId) match.office = toId(officeId);

  const [summaryRows, counterRows, serviceRows, hourRows, dailyRows] = await Promise.all([
    Token.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          completed: countIf('completed'),
          skipped: countIf('skipped'),
          cancelled: countIf('cancelled'),
          expired: countIf('expired'),
          priority: { $sum: { $cond: ['$priority', 1, 0] } },
          avgWaitMs: { $avg: waitMs },
          avgServiceMs: { $avg: serviceMs },
          days: { $addToSet: '$date' },
        },
      },
    ]),
    Token.aggregate([
      { $match: { ...match, status: 'completed', counter: { $ne: null } } },
      { $group: { _id: '$counter', served: { $sum: 1 }, avgServiceMs: { $avg: serviceMs } } },
      { $sort: { served: -1 } },
    ]),
    Token.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$service',
          total: { $sum: 1 },
          completed: countIf('completed'),
          avgWaitMs: { $avg: waitMs },
        },
      },
      { $sort: { total: -1 } },
    ]),
    Token.aggregate([
      { $match: { ...match, calledAt: { $ne: null } } },
      { $group: { _id: { $hour: { date: '$calledAt', timezone: env.tz } }, count: { $sum: 1 } } },
    ]),
    Token.aggregate([
      { $match: match },
      { $group: { _id: '$date', total: { $sum: 1 }, completed: countIf('completed'), avgWaitMs: { $avg: waitMs } } },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const s = summaryRows[0] || { total: 0, completed: 0, skipped: 0, cancelled: 0, expired: 0, priority: 0, days: [] };
  const avgWaitMin = toMin(s.avgWaitMs);
  const days = s.days?.length || 0;
  const baseline = Number(baselineMin) > 0 ? Number(baselineMin) : null;

  const [counters, services] = await Promise.all([
    Counter.find({ _id: { $in: counterRows.map((r) => r._id) } }).populate('office', 'code').lean(),
    Service.find({ _id: { $in: serviceRows.map((r) => r._id) } }).select('name prefix').lean(),
  ]);
  const counterMap = new Map(counters.map((c) => [String(c._id), c]));
  const serviceMap = new Map(services.map((x) => [String(x._id), x]));

  const hourMap = new Map(hourRows.map((r) => [r._id, r.count]));

  return {
    range: { from, to, officeId: officeId || null },
    summary: {
      total: s.total,
      completed: s.completed,
      skipped: s.skipped,
      cancelled: s.cancelled,
      expired: s.expired,
      priority: s.priority,
      completionRate: s.total ? Math.round((s.completed / s.total) * 1000) / 10 : null,
      avgWaitMin,
      avgServiceMin: toMin(s.avgServiceMs),
      activeDays: days,
      dailyThroughput: days ? Math.round((s.completed / days) * 10) / 10 : null,
      baselineMin: baseline,
      waitReductionPct:
        baseline && avgWaitMin != null ? Math.round(((baseline - avgWaitMin) / baseline) * 1000) / 10 : null,
    },
    perCounter: counterRows.map((r) => {
      const c = counterMap.get(String(r._id));
      return {
        id: String(r._id),
        name: c ? `${c.name}${c.office?.code ? ` (${c.office.code})` : ''}` : 'Unknown counter',
        served: r.served,
        avgServiceMin: toMin(r.avgServiceMs),
      };
    }),
    perService: serviceRows.map((r) => {
      const x = serviceMap.get(String(r._id));
      return {
        id: String(r._id),
        name: x ? x.name : 'Unknown service',
        prefix: x?.prefix || '',
        total: r.total,
        completed: r.completed,
        avgWaitMin: toMin(r.avgWaitMs),
      };
    }),
    peakHours: Array.from({ length: 24 }, (_, hour) => ({ hour, count: hourMap.get(hour) || 0 })),
    daily: dailyRows.map((r) => ({ date: r._id, total: r.total, completed: r.completed, avgWaitMin: toMin(r.avgWaitMs) })),
  };
}

/** Live overview used by the admin dashboard. */
export async function buildOverview(officeId) {
  const date = todayStr();
  const { queues, counters, tokens } = await buildQueues(officeId, date);

  const [statusRows, waitRows, issuedRows, staff, todayTokens, currentTokens] = await Promise.all([
    Token.aggregate([{ $match: { office: toId(officeId), date } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Token.aggregate([
      { $match: { office: toId(officeId), date, calledAt: { $ne: null } } },
      { $group: { _id: null, avg: { $avg: waitMs } } },
    ]),
    Sequence.find({ _id: { $in: Object.keys(queues).map((id) => `${id}:${date}`) } }).lean(),
    User.find({ office: officeId, role: 'staff', active: true }).select('name counter').lean(),
    Token.find({ office: officeId, date: { $gte: date } })
      .sort({ date: 1, createdAt: -1 })
      .limit(500)
      .populate('service', 'name prefix')
      .populate('counter', 'name')
      .lean(),
    Token.find({ _id: { $in: counters.map((c) => c.currentToken).filter(Boolean) } }).select('code status').lean(),
  ]);

  const counts = Object.fromEntries(statusRows.map((r) => [r._id, r.n]));
  const issued = new Map(issuedRows.map((r) => [r._id.split(':')[0], r.seq]));
  const staffByCounter = new Map(staff.filter((u) => u.counter).map((u) => [String(u.counter), u.name]));
  const currentMap = new Map(currentTokens.map((t) => [String(t._id), t]));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return {
    date,
    office: await Office.findById(officeId).select('name code').lean(),
    stats: {
      total,
      waiting: counts.waiting || 0,
      serving: (counts.called || 0) + (counts.in_progress || 0),
      completed: counts.completed || 0,
      skipped: counts.skipped || 0,
      cancelled: counts.cancelled || 0,
      avgWaitMin: toMin(waitRows[0]?.avg ?? null),
    },
    counters: counters.map((c) => {
      const cur = c.currentToken ? currentMap.get(String(c.currentToken)) : null;
      return {
        id: String(c._id),
        name: c.name,
        status: c.status,
        staff: staffByCounter.get(String(c._id)) || null,
        current: cur ? { code: cur.code, status: cur.status } : null,
      };
    }),
    queues: Object.entries(queues).map(([id, q]) => ({
      serviceId: id,
      name: q.service.name,
      prefix: q.service.prefix,
      waiting: q.waiting.length,
      serving: q.serving.length,
      activeCounters: q.activeCounters,
      avgMin: q.avgMin,
      newTokenEtaMin: q.newTokenEtaMin,
      issued: issued.get(id) || 0,
      limit: q.service.dailyTokenLimit,
    })),
    tokens: todayTokens.map((t) => ({
      id: String(t._id),
      date: t.date,
      code: t.code,
      serviceId: t.service?._id ? String(t.service._id) : '',
      name: t.name,
      mobile: t.mobile,
      service: t.service?.name || '',
      status: t.status,
      priority: t.priority,
      priorityReason: t.priorityReason,
      counter: t.counter?.name || '',
      source: t.source,
      createdAt: t.createdAt,
      calledAt: t.calledAt,
    })),
    liveTokenCount: tokens.length,
  };
}
