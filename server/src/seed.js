import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import Office from './models/Office.js';
import Department from './models/Department.js';
import Service from './models/Service.js';
import Counter from './models/Counter.js';
import User from './models/User.js';
import Token from './models/Token.js';
import Sequence from './models/Sequence.js';
import Notification from './models/Notification.js';
import { CATEGORIES } from './data/services.js';
import { addDays, todayStr, zonedDate } from './utils/time.js';

export const DEMO_ADMIN = { email: 'admin@jankram.gov.in', password: 'Admin@123' };
export const DEMO_STAFF_PASSWORD = 'Staff@123';

// One service centre offering every category in data/services.js. Each category becomes a department with its
// own counter, so staff are matched to the services they handle. Edit data/services.js to change the list.
const OFFICE = {
  name: 'JanKram Seva Kendra',
  code: 'JSK',
  address: 'Main Service Centre, District Headquarters',
};
const BLUEPRINT = [
  {
    ...OFFICE,
    departments: CATEGORIES.map((c, i) => ({
      name: c.name,
      order: i + 1,
      services: c.services.map((s, j) => ({ name: s.name, prefix: s.prefix, avg: s.avg ?? c.avg, limit: s.limit ?? c.limit, order: j + 1 })),
    })),
    counters: CATEGORIES.map((c, i) => ({ name: `Counter ${i + 1} - ${c.short}`, services: c.services.map((s) => s.prefix) })),
  },
];

// Offices from the earlier demo data. They are removed (with their services, counters, tokens and staff) when seeding.
const LEGACY_OFFICE_CODES = ['CSC', 'RTO'];
const SERVICE_START_TIME = '09:30';
const SERVICE_END_TIME = '23:30'; // token booking for a service closes at this time

async function removeLegacyDemoOffices() {
  const offices = await Office.find({ code: { $in: LEGACY_OFFICE_CODES } }).select('_id').lean();
  if (!offices.length) return 0;
  const ids = offices.map((o) => o._id);
  const serviceIds = (await Service.find({ office: { $in: ids } }).select('_id').lean()).map((s) => String(s._id));
  const tokenIds = (await Token.find({ office: { $in: ids } }).select('_id').lean()).map((t) => t._id);
  if (tokenIds.length) await Notification.deleteMany({ token: { $in: tokenIds } });
  if (serviceIds.length) await Sequence.deleteMany({ _id: { $regex: `^(${serviceIds.join('|')}):` } });
  await Token.deleteMany({ office: { $in: ids } });
  await User.deleteMany({ office: { $in: ids } });
  await Counter.deleteMany({ office: { $in: ids } });
  await Service.deleteMany({ office: { $in: ids } });
  await Department.deleteMany({ office: { $in: ids } });
  await Office.deleteMany({ _id: { $in: ids } });
  return ids.length;
}

const STAFF_NAMES = [
  'Rajesh Kumar',
  'Sunita Devi',
  'Amit Sharma',
  'Priya Singh',
  'Manoj Yadav',
  'Kavita Verma',
  'Sanjay Prasad',
];
const CITIZEN_NAMES = [
  'Ramesh Gupta', 'Anita Kumari', 'Vikas Mishra', 'Pooja Rani', 'Deepak Singh', 'Sushila Devi', 'Arjun Thakur',
  'Meena Kumari', 'Rakesh Jha', 'Neha Sinha', 'Suresh Pandey', 'Rekha Verma', 'Mohit Agarwal', 'Geeta Sharma',
];

const rand = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const mobile = () => `${pick([6, 7, 8, 9])}${String(randInt(0, 999999999)).padStart(9, '0')}`;

export async function seedDatabase({ demo = false } = {}) {
  const created = { offices: [], counters: [] };
  let staffIndex = 0;

  // Move accounts created with the old @dqms.gov.in domain to @jankram.gov.in (no-op when none exist).
  await User.collection.updateMany({ email: /@dqms\.gov\.in$/ }, [
    { $set: { email: { $replaceOne: { input: '$email', find: '@dqms.gov.in', replacement: '@jankram.gov.in' } } } },
  ]);

  const removed = await removeLegacyDemoOffices();
  if (removed) console.log(`Removed ${removed} old demo office(s) (${LEGACY_OFFICE_CODES.join(', ')}) and their data.`);

  for (const o of BLUEPRINT) {
    const office = await Office.findOneAndUpdate({ code: o.code }, { name: o.name, address: o.address, active: true }, { upsert: true, new: true, setDefaultsOnInsert: true });
    created.offices.push(office);
    const serviceByPrefix = new Map();

    for (const d of o.departments) {
      const department = await Department.findOneAndUpdate({ office: office._id, name: d.name }, { active: true, order: d.order }, { upsert: true, new: true, setDefaultsOnInsert: true });
      for (const s of d.services) {
        const service = await Service.findOneAndUpdate(
          { office: office._id, prefix: s.prefix },
          {
            office: office._id,
            department: department._id,
            name: s.name,
            avgDurationMin: s.avg,
            dailyTokenLimit: s.limit,
            order: s.order,
            startTime: SERVICE_START_TIME,
            endTime: SERVICE_END_TIME,
            active: true,
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
        serviceByPrefix.set(s.prefix, service);
      }
    }

    // Hide anything no longer listed in data/services.js (deactivate, so old token history stays intact).
    const keepDepts = o.departments.map((d) => d.name);
    const keepPrefixes = o.departments.flatMap((d) => d.services.map((s) => s.prefix));
    const keepCounters = o.counters.map((c) => c.name);
    await Department.updateMany({ office: office._id, name: { $nin: keepDepts } }, { active: false });
    await Service.updateMany({ office: office._id, prefix: { $nin: keepPrefixes } }, { active: false });
    const staleCounters = await Counter.find({ office: office._id, name: { $nin: keepCounters } }).select('_id').lean();
    const staleIds = staleCounters.map((c) => c._id);
    await Counter.updateMany({ _id: { $in: staleIds } }, { active: false, status: 'closed', currentToken: null });
    await User.updateMany({ role: 'staff', counter: { $in: staleIds } }, { active: false }); // staff of removed categories

    for (const c of o.counters) {
      const counter = await Counter.findOneAndUpdate(
        { office: office._id, name: c.name },
        { services: c.services.map((p) => serviceByPrefix.get(p)._id), active: true },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      created.counters.push(counter);

      staffIndex += 1;
      const email = `staff${staffIndex}@jankram.gov.in`;
      if (!(await User.exists({ email }))) {
        await User.create({
          name: STAFF_NAMES[(staffIndex - 1) % STAFF_NAMES.length],
          email,
          passwordHash: await User.hashPassword(DEMO_STAFF_PASSWORD),
          role: 'staff',
          office: office._id,
          counter: counter._id,
        });
      }
    }
  }

  if (!(await User.exists({ email: DEMO_ADMIN.email }))) {
    await User.create({
      name: 'System Administrator',
      email: DEMO_ADMIN.email,
      passwordHash: await User.hashPassword(DEMO_ADMIN.password),
      role: 'admin',
    });
  }

  if (demo) await seedHistory();
  return created;
}

/** Past 7 days of realistic activity so the reports have something to show. Skips if already present. */
async function seedHistory() {
  if (await Token.exists({ trackingId: /^demo/ })) return 0;
  const services = await Service.find({ active: true }).lean();
  const counters = await Counter.find({ active: true }).lean();
  const today = todayStr();
  const docs = [];

  for (let back = 7; back >= 1; back -= 1) {
    const date = addDays(today, -back);
    for (const service of services) {
      const serviceCounters = counters.filter((c) => String(c.office) === String(service.office) && c.services.some((x) => String(x) === String(service._id)));
      if (!serviceCounters.length) continue;
      const count = randInt(Math.round(service.dailyTokenLimit * 0.25), Math.round(service.dailyTokenLimit * 0.6));
      // Arrival times cluster around late morning, the typical government-office peak.
      const arrivals = Array.from({ length: count }, () => {
        const hour = Math.min(16.5, Math.max(9.5, 11.7 + (Math.random() + Math.random() + Math.random() - 1.5) * 4));
        return hour * 60;
      }).sort((a, b) => a - b);

      const free = new Map(serviceCounters.map((c) => [String(c._id), 0]));
      arrivals.forEach((arrivalMin, i) => {
        const seq = i + 1;
        const queuedAt = zonedDate(date, '00:00').getTime() + arrivalMin * 60000;
        const roll = Math.random();
        const base = {
          office: service.office,
          department: service.department,
          service: service._id,
          code: `${service.prefix}-${String(seq).padStart(3, '0')}`,
          seq,
          date,
          trackingId: `demo${crypto.randomBytes(8).toString('base64url')}`,
          name: pick(CITIZEN_NAMES),
          mobile: mobile(),
          priority: Math.random() < 0.06,
          source: 'online',
          createdAt: new Date(queuedAt - randInt(5, 90) * 60000),
          queuedAt: new Date(queuedAt),
        };
        if (roll < 0.07) {
          docs.push({ ...base, status: 'cancelled', cancelledAt: new Date(queuedAt + 5 * 60000) });
          return;
        }
        // The counter that frees up first serves the token (simple discrete-event simulation).
        const [counterId, freeAt] = [...free.entries()].sort((a, b) => a[1] - b[1])[0];
        const startMin = Math.max(arrivalMin, freeAt);
        const calledAt = zonedDate(date, '00:00').getTime() + startMin * 60000;
        if (roll < 0.12) {
          docs.push({ ...base, status: 'skipped', counter: counterId, calledAt: new Date(calledAt), skippedAt: new Date(calledAt + 2 * 60000) });
          free.set(counterId, startMin + 2);
          return;
        }
        const duration = Math.max(2, service.avgDurationMin * rand(0.7, 1.35));
        free.set(counterId, startMin + duration + 0.5);
        docs.push({
          ...base,
          status: 'completed',
          counter: counterId,
          calledAt: new Date(calledAt),
          startedAt: new Date(calledAt + 30000),
          completedAt: new Date(calledAt + duration * 60000),
        });
      });
    }
  }
  await Token.insertMany(docs, { ordered: false });
  return docs.length;
}

async function runCli() {
  await mongoose.connect(env.mongoUri);
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const demo = process.argv.includes('--demo');
  const created = await seedDatabase({ demo });
  console.log('\nSeed complete.\n');
  console.log(`  Admin  : ${DEMO_ADMIN.email} / ${DEMO_ADMIN.password}`);
  console.log(`  Staff  : staff1@jankram.gov.in ... staff${created.counters.length}@jankram.gov.in / ${DEMO_STAFF_PASSWORD}`);
  if (demo) console.log('  Demo   : 7 days of sample token history added for the reports');
  console.log('\nChange these passwords before any real deployment.\n');
  await Sequence.init();
  await mongoose.disconnect();
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}