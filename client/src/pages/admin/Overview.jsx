import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { Alert, ConfirmModal, CounterBadge, Empty, Field, Kpi, LiveDot, Modal, PriorityBadge, Spinner, StatusBadge, useFetch, useToast } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { fmtDate, fmtMinutes, fmtTime } from '../../lib/format.js';
import { useLive } from '../../lib/useLive.js';

const REASONS = ['Senior citizen', 'Differently-abled', 'Pregnant woman', 'Medical emergency', 'Other'];
const STATUS_FILTERS = ['all', 'waiting', 'called', 'in_progress', 'completed', 'skipped', 'cancelled'];

const savedOffice = () => {
  try {
    return localStorage.getItem('dqms_admin_office') || '';
  } catch {
    return '';
  }
};

export default function AdminOverview() {
  const toast = useToast();
  const offices = useFetch(() => api.get('/admin/offices'), []);
  const [officeId, setOfficeId] = useState(savedOffice);
  const [status, setStatus] = useState('all');
  const [scope, setScope] = useState('all'); // all | today | upcoming
  const [open, setOpen] = useState(() => new Set()); // service ids whose token list is expanded
  const [q, setQ] = useState('');
  const [modal, setModal] = useState(null); // { type: 'issue' } | { type: 'priority'|'cancel', token }

  const activeOffices = useMemo(() => (offices.data || []).filter((o) => o.active), [offices.data]);

  useEffect(() => {
    if (!activeOffices.length) return;
    if (!activeOffices.some((o) => o._id === officeId)) setOfficeId(activeOffices[0]._id);
  }, [activeOffices, officeId]);

  useEffect(() => {
    try {
      if (officeId) localStorage.setItem('dqms_admin_office', officeId);
    } catch {
      /* ignore */
    }
  }, [officeId]);

  const ov = useFetch(() => (officeId ? api.get(`/admin/overview?officeId=${officeId}`) : Promise.resolve(null)), [officeId]);
  const connected = useLive(officeId, ov.reload, { pollMs: 20000 });
  const d = ov.data;

  const run = async (fn, okMsg) => {
    try {
      await fn();
      if (okMsg) toast.success(okMsg);
      ov.reload();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const tokens = useMemo(() => {
    if (!d) return [];
    const needle = q.trim().toLowerCase();
    const inScope = (t) => scope === 'all' || (scope === 'today' ? t.date === d.date : t.date > d.date);
    return d.tokens.filter((t) => inScope(t) && (status === 'all' || t.status === status) && (!needle || [t.code, t.name, t.mobile].some((x) => x.toLowerCase().includes(needle))));
  }, [d, status, q, scope]);

  const toggleOpen = (id) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // One row per service (with its filtered tokens). While a filter is active, services with no match are hidden.
  const serviceRows = useMemo(() => {
    if (!d) return [];
    const filtering = q.trim() !== '' || status !== 'all' || scope !== 'all';
    const byService = new Map();
    for (const t of tokens) {
      if (!byService.has(t.serviceId)) byService.set(t.serviceId, []);
      byService.get(t.serviceId).push(t);
    }
    const known = new Set(d.queues.map((s) => s.serviceId));
    const rows = d.queues.map((s) => ({ ...s, tokens: byService.get(s.serviceId) || [] }));
    // Tokens whose service is no longer active still need to be reachable.
    for (const [id, list] of byService) {
      if (!known.has(id)) rows.push({ serviceId: id, name: list[0].service || 'Other service', prefix: '', tokens: list });
    }
    return filtering ? rows.filter((r) => r.tokens.length) : rows;
  }, [d, tokens, q, status, scope]);

  if (offices.loading && !offices.data) return <Spinner />;
  if (offices.error && !offices.data) return <Alert kind="error">{offices.error.message}</Alert>;
  if (activeOffices.length === 0) {
    return (
      <Empty icon="building">
        No active offices yet. <Link to="/admin/setup">Add an office, services and counters</Link> to get started.
      </Empty>
    );
  }

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.6rem' }}>Live overview</h1>
          <p>Real-time queue performance for today.</p>
        </div>
        <div className="row">
          <LiveDot connected={connected} />
          <select aria-label="Office" value={officeId} onChange={(e) => setOfficeId(e.target.value)} style={{ width: 'auto', minWidth: 220 }}>
            {activeOffices.map((o) => (
              <option key={o._id} value={o._id}>
                {o.name}
              </option>
            ))}
          </select>
          <button className="btn btn-saffron" onClick={() => setModal({ type: 'issue' })}>
            <Icon name="star" size={16} /> Issue priority token
          </button>
        </div>
      </div>

      {ov.loading && !d && <Spinner />}
      {ov.error && !d && <Alert kind="error">{ov.error.message}</Alert>}

      {d && (
        <>
          <div className="grid cols-4">
            <Kpi label="Tokens today" value={d.stats.total} tone="navy" />
            <Kpi label="Waiting" value={d.stats.waiting} tone="saffron" sub={`${d.stats.serving} being served`} />
            <Kpi label="Completed" value={d.stats.completed} tone="green" sub={`${d.stats.skipped} skipped · ${d.stats.cancelled} cancelled`} />
            <Kpi label="Avg. waiting time" value={d.stats.avgWaitMin != null ? fmtMinutes(d.stats.avgWaitMin) : '-'} tone="navy" sub="from booking to call" />
          </div>

          <div className="card">
            <div className="card-head">
              <h2>Counters</h2>
              <Link to={`/board/${officeId}`} className="btn btn-ghost btn-sm" target="_blank" rel="noreferrer">
                <Icon name="monitor" size={16} /> Open display board
              </Link>
            </div>
            {d.counters.length === 0 ? (
              <Empty icon="users">No counters configured for this office.</Empty>
            ) : (
              <div className="counter-grid">
                {d.counters.map((c) => (
                  <div key={c.id} className={`counter-tile is-${c.status}`}>
                    <div className="tile-row" style={{ marginTop: 0 }}>
                      <h4>{c.name}</h4>
                      <CounterBadge status={c.status} />
                    </div>
                    <div className={`now ${c.current ? '' : 'idle'}`}>{c.current ? c.current.code : '---'}</div>
                    <div className="small muted">{c.staff ? `Operator: ${c.staff}` : 'No operator assigned'}</div>
                    {c.status !== 'closed' && !c.current && (
                      <button className="btn btn-ghost btn-sm" style={{ marginTop: 10 }} onClick={() => run(() => api.post(`/admin/counters/${c.id}/force-close`), `${c.name} closed.`)}>
                        Force close
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card flush">
            <div className="card-head" style={{ padding: '18px 22px 0' }}>
              <h2>Queues &amp; tokens by service</h2>
              <div className="toolbar">
                <input type="text" placeholder="Search token, name, mobile" aria-label="Search tokens" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 230 }} />
                <select aria-label="Filter by day" value={scope} onChange={(e) => setScope(e.target.value)} style={{ width: 'auto' }}>
                  <option value="all">All</option>
                  <option value="today">Today only</option>
                  <option value="upcoming">Upcoming only</option>
                </select>
                <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto' }}>
                  {STATUS_FILTERS.map((s) => (
                    <option key={s} value={s}>
                      {s === 'all' ? 'All statuses' : s.replace('_', ' ')}
                    </option>
                  ))}
                </select>
                <button className="btn btn-ghost btn-sm" onClick={() => setOpen(new Set(serviceRows.filter((r) => r.tokens.length).map((r) => r.serviceId)))}>
                  Expand all
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => setOpen(new Set())}>
                  Collapse all
                </button>
              </div>
            </div>
            {serviceRows.length === 0 ? (
              <Empty icon="ticket">No services or tokens match.</Empty>
            ) : (
              <div className="table-wrap" style={{ marginTop: 12, maxHeight: 640, overflowY: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Service</th>
                      <th className="num">Tokens</th>
                      <th className="num">Waiting</th>
                      <th className="num">Serving</th>
                      <th className="num">Counters</th>
                      <th className="num">Avg. min</th>
                      <th className="num">Est. wait</th>
                      <th>Issued today</th>
                    </tr>
                  </thead>
                  <tbody>
                    {serviceRows.map((s) => {
                      const expanded = s.tokens.length > 0 && (open.has(s.serviceId) || (q.trim() !== '' && s.tokens.length > 0));
                      return (
                        <Fragment key={s.serviceId}>
                          <tr
                            onClick={() => s.tokens.length && toggleOpen(s.serviceId)}
                            style={{ cursor: s.tokens.length ? 'pointer' : 'default' }}
                          >
                            <td>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                aria-expanded={expanded}
                                aria-label={`${expanded ? 'Hide' : 'Show'} tokens for ${s.name}`}
                                disabled={!s.tokens.length}
                                style={{ padding: '0 6px', marginRight: 6 }}
                              >
                                {expanded ? '▾' : '▸'}
                              </button>
                              {s.prefix && <span className="tag">{s.prefix}</span>} <b>{s.name}</b>
                            </td>
                            <td className="num">{s.tokens.length}</td>
                            <td className="num">{s.waiting ?? '-'}</td>
                            <td className="num">{s.serving ?? '-'}</td>
                            <td className="num">{s.activeCounters == null ? '-' : s.activeCounters === 0 ? <span className="tag warn">0</span> : s.activeCounters}</td>
                            <td className="num">{s.avgMin ?? '-'}</td>
                            <td className="num">{s.activeCounters ? fmtMinutes(s.newTokenEtaMin) : '-'}</td>
                            <td style={{ minWidth: 110 }}>
                              {s.limit ? (
                                <>
                                  <div className="small">
                                    {s.issued} / {s.limit}
                                  </div>
                                  <div className="mini-bar">
                                    <i style={{ width: `${Math.min(100, (s.issued / s.limit) * 100)}%` }} />
                                  </div>
                                </>
                              ) : (
                                '-'
                              )}
                            </td>
                          </tr>
                          {expanded && (
                            <tr>
                              <td colSpan={8} style={{ padding: 0, background: 'var(--surface-2, #f7f8fb)' }}>
                                <table style={{ margin: 0, width: '100%' }}>
                                  <thead>
                                    <tr>
                                      <th>Token</th>
                                      <th>For date</th>
                                      <th>Citizen</th>
                                      <th>Status</th>
                                      <th>Counter</th>
                                      <th>Booked</th>
                                      <th aria-label="Actions" />
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {s.tokens.map((t) => (
                                      <tr key={t.id}>
                                        <td>
                                          <b style={{ fontFamily: 'Poppins' }}>{t.code}</b> {t.priority && <PriorityBadge reason={t.priorityReason} />}
                                        </td>
                                        <td>{t.date === d.date ? <b>Today</b> : fmtDate(t.date)}</td>
                                        <td>
                                          {t.name}
                                          <div className="small faint">{t.mobile}</div>
                                        </td>
                                        <td>
                                          <StatusBadge status={t.status} />
                                        </td>
                                        <td>{t.counter || '-'}</td>
                                        <td>
                                          {fmtTime(t.createdAt)}
                                          {t.source === 'admin' && <div className="small faint">by admin</div>}
                                        </td>
                                        <td>
                                          <div className="actions" style={{ flexWrap: 'wrap' }}>
                                            {t.status === 'waiting' && t.date === d.date && (
                                              <button
                                                className="btn btn-ghost btn-sm"
                                                onClick={() => (t.priority ? run(() => api.patch(`/admin/tokens/${t.id}/priority`, { priority: false }), 'Priority removed.') : setModal({ type: 'priority', token: t }))}
                                              >
                                                <Icon name="star" size={14} /> {t.priority ? 'Standard' : 'Priority'}
                                              </button>
                                            )}
                                            {t.status === 'skipped' && (
                                              <button className="btn btn-ghost btn-sm" onClick={() => run(() => api.post(`/admin/tokens/${t.id}/requeue`), `${t.code} is back in the queue.`)}>
                                                Put back
                                              </button>
                                            )}
                                            {(t.status === 'waiting' || t.status === 'called') && (
                                              <button className="btn btn-danger btn-sm" onClick={() => setModal({ type: 'cancel', token: t })}>
                                                Cancel
                                              </button>
                                            )}
                                          </div>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {modal?.type === 'issue' && <IssueModal officeId={officeId} onClose={() => setModal(null)} onDone={ov.reload} />}
      {modal?.type === 'priority' && (
        <PriorityModal
          token={modal.token}
          onClose={() => setModal(null)}
          onSubmit={async (reason) => {
            await run(() => api.patch(`/admin/tokens/${modal.token.id}/priority`, { priority: true, reason }), `${modal.token.code} moved to the front (priority).`);
            setModal(null);
          }}
        />
      )}
      {modal?.type === 'cancel' && (
        <ConfirmModal
          title="Cancel this token?"
          message={`Token ${modal.token.code} (${modal.token.name}) will be cancelled and the citizen will be notified.`}
          confirmLabel="Cancel token"
          danger
          onClose={() => setModal(null)}
          onConfirm={async () => {
            await run(() => api.post(`/admin/tokens/${modal.token.id}/cancel`), `${modal.token.code} cancelled.`);
            setModal(null);
          }}
        />
      )}
    </div>
  );
}

function ReasonSelect({ reason, setReason, other, setOther }) {
  return (
    <>
      <Field label="Priority reason" required htmlFor="reason">
        <select id="reason" value={reason} onChange={(e) => setReason(e.target.value)}>
          {REASONS.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </Field>
      {reason === 'Other' && (
        <Field label="Describe the reason" required htmlFor="other">
          <input id="other" type="text" maxLength={100} value={other} onChange={(e) => setOther(e.target.value)} />
        </Field>
      )}
    </>
  );
}

function PriorityModal({ token, onClose, onSubmit }) {
  const [reason, setReason] = useState(REASONS[0]);
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const final = reason === 'Other' ? other.trim() : reason;
  return (
    <Modal
      title={`Give ${token.code} priority`}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Go back
          </button>
          <button
            className="btn"
            disabled={busy || !final}
            onClick={async () => {
              setBusy(true);
              await onSubmit(final);
              setBusy(false);
            }}
          >
            Move to front
          </button>
        </>
      }
    >
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>
          Priority tokens are called before regular tokens for the same service.
        </p>
        <ReasonSelect reason={reason} setReason={setReason} other={other} setOther={setOther} />
      </div>
    </Modal>
  );
}

function IssueModal({ officeId, onClose, onDone }) {
  const toast = useToast();
  const services = useFetch(() => api.get(`/admin/services?office=${officeId}`), [officeId]);
  const [form, setForm] = useState({ serviceId: '', name: '', mobile: '', email: '' });
  const [reason, setReason] = useState(REASONS[0]);
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [issued, setIssued] = useState(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const list = (services.data || []).filter((s) => s.active);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const view = await api.post('/admin/tokens/priority', { ...form, reason: reason === 'Other' ? other.trim() || 'Priority' : reason });
      setIssued(view);
      toast.success(`Priority token ${view.code} issued.`);
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (issued) {
    return (
      <Modal
        title="Priority token issued"
        onClose={onClose}
        footer={
          <>
            <Link className="btn btn-ghost" to={`/track/${issued.trackingId}`} target="_blank" rel="noreferrer">
              Open tracking page
            </Link>
            <button className="btn" onClick={onClose}>
              Done
            </button>
          </>
        }
      >
        <div className="center">
          <div className="ticket-code">{issued.code}</div>
          <p className="muted">
            {issued.service.name} · {issued.name}
            <br />
            {issued.etaMin != null && `Estimated wait: ${fmtMinutes(issued.etaMin)}`}
          </p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title="Issue priority token"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-saffron" type="submit" form="issue-form" disabled={busy || !form.serviceId}>
            {busy ? 'Issuing...' : 'Issue token'}
          </button>
        </>
      }
    >
      <form id="issue-form" className="form-grid" onSubmit={submit}>
        <Field label="Service" required htmlFor="svc" className="full">
          <select id="svc" value={form.serviceId} onChange={set('serviceId')} required>
            <option value="">Select a service...</option>
            {list.map((s) => (
              <option key={s._id} value={s._id}>
                {s.prefix} - {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Citizen name" required htmlFor="pname">
          <input id="pname" type="text" value={form.name} onChange={set('name')} required />
        </Field>
        <Field label="Mobile number" required htmlFor="pmobile">
          <div className="input-prefix">
            <span>+91</span>
            <input id="pmobile" type="tel" inputMode="numeric" value={form.mobile} onChange={set('mobile')} required />
          </div>
        </Field>
        <Field label="Email (optional)" htmlFor="pemail" className="full">
          <input id="pemail" type="email" value={form.email} onChange={set('email')} />
        </Field>
        <div className="full" style={{ display: 'grid', gap: 16 }}>
          <ReasonSelect reason={reason} setReason={setReason} other={other} setOther={setOther} />
        </div>
        {error && (
          <div className="full">
            <Alert kind="error">{error}</Alert>
          </div>
        )}
      </form>
    </Modal>
  );
}