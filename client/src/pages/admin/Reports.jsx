import { useMemo, useState } from 'react';
import { Alert, Empty, Field, Kpi, Spinner, useFetch } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { addDaysStr, fmtDate, fmtMinutes } from '../../lib/format.js';

const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

function Bars({ items, height = 110, label }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const peak = Math.max(...items.map((i) => i.value));
  const step = Math.ceil(items.length / 12);
  return (
    <div className="bars" role="img" aria-label={label}>
      {items.map((i, idx) => (
        <div key={i.key} className="bar-col" title={`${i.title}: ${i.value}`}>
          <span className="bar-val">{i.value || ''}</span>
          <div className={`bar ${peak > 0 && i.value === peak && i.highlight ? 'peak' : ''}`} style={{ height: Math.max(2, Math.round((i.value / max) * height)) }} />
          <span className="bar-lab">{idx % step === 0 ? i.label : ' '}</span>
        </div>
      ))}
    </div>
  );
}

function downloadCsv(report) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [
    ['Queue performance report', `${report.range.from} to ${report.range.to}`],
    [],
    ['Summary'],
    ...Object.entries(report.summary).map(([k, v]) => [k, v]),
    [],
    ['Daily'],
    ['Date', 'Tokens', 'Completed', 'Avg wait (min)'],
    ...report.daily.map((d) => [d.date, d.total, d.completed, d.avgWaitMin]),
    [],
    ['Per counter'],
    ['Counter', 'Tokens served', 'Avg service (min)'],
    ...report.perCounter.map((c) => [c.name, c.served, c.avgServiceMin]),
    [],
    ['Per service'],
    ['Service', 'Tokens', 'Completed', 'Avg wait (min)'],
    ...report.perService.map((s) => [s.name, s.total, s.completed, s.avgWaitMin]),
    [],
    ['Peak hours'],
    ['Hour', 'Tokens called'],
    ...report.peakHours.map((h) => [`${String(h.hour).padStart(2, '0')}:00`, h.count]),
  ];
  const csv = rows.map((r) => r.map(esc).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `queue-report-${report.range.from}-to-${report.range.to}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function Reports() {
  const today = todayIST();
  const [officeId, setOfficeId] = useState('');
  const [from, setFrom] = useState(addDaysStr(today, -6));
  const [to, setTo] = useState(today);
  const [baseline, setBaseline] = useState('');

  const offices = useFetch(() => api.get('/admin/offices'), []);
  const qs = new URLSearchParams({ from, to });
  if (officeId) qs.set('officeId', officeId);
  if (Number(baseline) > 0) qs.set('baseline', baseline);
  const rep = useFetch(() => (from && to && from <= to ? api.get(`/admin/reports?${qs}`) : Promise.resolve(null)), [officeId, from, to, baseline]);
  const r = rep.data;

  const peak = useMemo(() => {
    if (!r) return [];
    const active = r.peakHours.filter((h) => h.count > 0).map((h) => h.hour);
    const lo = Math.min(9, ...(active.length ? active : [9]));
    const hi = Math.max(17, ...(active.length ? active : [17]));
    return r.peakHours.filter((h) => h.hour >= lo && h.hour <= hi).map((h) => ({ key: h.hour, value: h.count, label: `${String(h.hour).padStart(2, '0')}h`, title: `${String(h.hour).padStart(2, '0')}:00`, highlight: true }));
  }, [r]);

  const preset = (days) => {
    setTo(today);
    setFrom(addDaysStr(today, -(days - 1)));
  };
  const maxServed = Math.max(1, ...(r?.perCounter.map((c) => c.served) || [1]));

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.6rem' }}>Reports</h1>
          <p>Average waiting time, tokens served per counter and peak hours.</p>
        </div>
        <div className="row no-print">
          <button className="btn btn-ghost btn-sm" disabled={!r} onClick={() => r && downloadCsv(r)}>
            Download CSV
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => window.print()}>
            Print
          </button>
        </div>
      </div>

      <div className="card no-print">
        <div className="toolbar">
          <Field label="Office" htmlFor="r-office">
            <select id="r-office" value={officeId} onChange={(e) => setOfficeId(e.target.value)}>
              <option value="">All offices</option>
              {(offices.data || []).map((o) => (
                <option key={o._id} value={o._id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="From" htmlFor="r-from">
            <input id="r-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="To" htmlFor="r-to">
            <input id="r-to" type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Field label="Wait before this system (min)" htmlFor="r-base" hint="Optional - to calculate the % wait reduction.">
            <input id="r-base" type="number" min="0" value={baseline} onChange={(e) => setBaseline(e.target.value)} placeholder="e.g. 45" />
          </Field>
          <div className="chips" style={{ paddingBottom: 4 }}>
            <button className="chip" onClick={() => preset(1)}>
              Today
            </button>
            <button className="chip" onClick={() => preset(7)}>
              7 days
            </button>
            <button className="chip" onClick={() => preset(30)}>
              30 days
            </button>
          </div>
        </div>
      </div>

      {from > to && <Alert kind="warn">The start date must be before the end date.</Alert>}
      {rep.loading && !r && <Spinner />}
      {rep.error && <Alert kind="error">{rep.error.message}</Alert>}

      {r && r.summary.total === 0 && <Empty icon="chart">No tokens were issued in this period.</Empty>}

      {r && r.summary.total > 0 && (
        <>
          <p className="muted small" style={{ margin: 0 }}>
            {fmtDate(r.range.from)} to {fmtDate(r.range.to)} · {r.summary.activeDays} active day{r.summary.activeDays === 1 ? '' : 's'}
          </p>
          <div className="grid cols-3">
            <Kpi label="Tokens issued" value={r.summary.total} tone="navy" sub={`${r.summary.priority} priority`} />
            <Kpi label="Service completion rate" value={r.summary.completionRate != null ? `${r.summary.completionRate}%` : '-'} tone="green" sub={`${r.summary.completed} completed · ${r.summary.skipped} skipped · ${r.summary.cancelled} cancelled`} />
            <Kpi label="Daily throughput" value={r.summary.dailyThroughput ?? '-'} tone="saffron" sub="tokens completed per active day" />
            <Kpi label="Avg. waiting time" value={fmtMinutes(r.summary.avgWaitMin)} tone="navy" sub="booking/arrival to call" />
            <Kpi label="Avg. service time" value={fmtMinutes(r.summary.avgServiceMin)} tone="green" />
            <Kpi
              label="Wait-time reduction"
              value={r.summary.waitReductionPct != null ? `${r.summary.waitReductionPct}%` : '-'}
              tone={r.summary.waitReductionPct != null && r.summary.waitReductionPct < 0 ? 'red' : 'saffron'}
              sub={r.summary.baselineMin ? `vs ${r.summary.baselineMin} min before` : 'enter a baseline above'}
            />
          </div>

          <div className="grid cols-2">
            <div className="card">
              <div className="card-head">
                <h3>Tokens per day</h3>
              </div>
              <Bars items={r.daily.map((d) => ({ key: d.date, value: d.total, label: fmtDate(d.date, { noWeekday: true }).slice(0, 6), title: fmtDate(d.date) }))} label="Tokens issued per day" />
            </div>
            <div className="card">
              <div className="card-head">
                <h3>Peak hours</h3>
                <span className="small muted">tokens called, by hour</span>
              </div>
              <Bars items={peak} label="Tokens called per hour of the day" />
            </div>
          </div>

          <div className="grid cols-2">
            <div className="card">
              <div className="card-head">
                <h3>Tokens served per counter</h3>
              </div>
              {r.perCounter.length === 0 ? (
                <p className="muted small">No completed tokens in this period.</p>
              ) : (
                r.perCounter.map((c) => (
                  <div className="hbar" key={c.id}>
                    <span className="name" title={c.name}>
                      {c.name}
                    </span>
                    <span className="track">
                      <span className="fill" style={{ width: `${(c.served / maxServed) * 100}%` }} />
                    </span>
                    <b>{c.served}</b>
                  </div>
                ))
              )}
            </div>
            <div className="card flush">
              <div className="card-head" style={{ padding: '18px 22px 0' }}>
                <h3>By service</h3>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Service</th>
                      <th className="num">Tokens</th>
                      <th className="num">Completed</th>
                      <th className="num">Avg. wait</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.perService.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <span className="tag">{s.prefix}</span> {s.name}
                        </td>
                        <td className="num">{s.total}</td>
                        <td className="num">{s.completed}</td>
                        <td className="num">{fmtMinutes(s.avgWaitMin)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
