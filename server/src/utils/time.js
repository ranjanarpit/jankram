import { env } from '../config/env.js';

const dateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: env.tz,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: env.tz,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** YYYY-MM-DD in the office time zone. */
export const dateStr = (d = new Date()) => dateFmt.format(d);
export const todayStr = () => dateStr(new Date());

export const isValidDate = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/** Add n days to a YYYY-MM-DD string (pure calendar arithmetic). */
export const addDays = (s, n) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

export const hhmmToMin = (s) => {
  const [h, m] = String(s).split(':').map(Number);
  return h * 60 + m;
};

/** Minutes since local midnight, in the office time zone. */
export const minutesNow = () => {
  const [h, m] = timeFmt.format(new Date()).split(':').map(Number);
  return h * 60 + m;
};

/** A JS Date for "date + HH:MM" in the office time zone (fixed offset). */
export const zonedDate = (date, hhmm) => new Date(`${date}T${hhmm}:00${env.tzOffset}`);

export const dateLabel = (s) =>
  new Date(`${s}T00:00:00Z`).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
