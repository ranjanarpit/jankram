export const STATUS_LABEL = {
  waiting: 'Waiting',
  called: 'Called',
  in_progress: 'In progress',
  completed: 'Completed',
  skipped: 'Skipped',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

export const STATUS_CLASS = {
  waiting: 'badge-waiting',
  called: 'badge-called',
  in_progress: 'badge-progress',
  completed: 'badge-done',
  skipped: 'badge-skipped',
  cancelled: 'badge-cancelled',
  expired: 'badge-cancelled',
};

export const COUNTER_LABEL = { open: 'Open', paused: 'Paused', closed: 'Closed' };

/** 75 -> "1 hr 15 min", 12 -> "12 min" */
export function fmtMinutes(n) {
  if (n == null || Number.isNaN(n)) return '-';
  const m = Math.round(n);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} hr ${r} min` : `${h} hr`;
}

export const fmtTime = (d) =>
  d ? new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) : '-';

export const fmtDateTime = (d) =>
  d
    ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })
    : '-';

/** "2026-11-12" -> "Thu, 12 Nov 2026" (no time-zone shifting) */
export function fmtDate(s, opts = {}) {
  if (!s) return '-';
  return new Date(`${s}T00:00:00Z`).toLocaleDateString('en-IN', {
    weekday: opts.noWeekday ? undefined : 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export const addDaysStr = (s, n) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

export const dateRange = (from, count) => Array.from({ length: count }, (_, i) => addDaysStr(from, i));

/** 1 -> i, 2 -> ii, 4 -> iv ... (lower-case roman numerals, for numbering services inside a category). */
export function toRoman(n) {
  const map = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let out = '';
  for (const [v, r] of map) while (n >= v) { out += r; n -= v; }
  return out;
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;