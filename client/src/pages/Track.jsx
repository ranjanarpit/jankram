import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Alert, ConfirmModal, Empty, Field, LiveDot, Modal, PriorityBadge, Spinner, StatusBadge, useFetch, useToast } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { addDaysStr, fmtDate, fmtDateTime, fmtMinutes, fmtTime } from '../lib/format.js';
import { useLive } from '../lib/useLive.js';

/* Look up a token by number + mobile                                  */

export function TrackLookup() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [mobile, setMobile] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const stats = useFetch(() => api.get('/public/stats'), []);

  let recent = null;
  try {
    recent = JSON.parse(localStorage.getItem('dqms_recent_token') || 'null');
  } catch {
    recent = null;
  }

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { trackingId } = await api.post('/public/tokens/lookup', { code, mobile });
      navigate(`/track/${trackingId}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="hero hero-sm">
        <div className="wrap">
          <p className="hi eyebrow">अपना टोकन ट्रैक करें</p>
          <h1>Track your token</h1>
          <p className="lead">Enter the token number from your SMS or ticket and the mobile number used for booking.</p>
          <div className="hero-stats">
            <div className="hero-stat"><b>{stats.data ? stats.data.tokensToday : '-'}</b><span>Tokens today</span></div>
            <div className="hero-stat"><b>{stats.data ? stats.data.waiting : '-'}</b><span>Waiting now</span></div>
            <div className="hero-stat"><b>{stats.data ? stats.data.served : '-'}</b><span>Citizens served</span></div>
          </div>
        </div>
      </section>

      <div className="page pull-up" style={{ paddingTop: 0 }}>
        <div className="wrap stack">
          <div className="info-grid">
            <div className="stack">
              {recent && (
                <div className="card accent">
                  <div className="row between">
                    <div>
                      <div className="small muted">Your most recent token</div>
                      <b style={{ fontFamily: 'Poppins', fontSize: '1.4rem', color: 'var(--navy)' }}>{recent.code}</b>
                      <span className="small muted"> · {fmtDate(recent.date)}</span>
                    </div>
                    <Link className="btn btn-sm" to={`/track/${recent.trackingId}`}>
                      Open
                    </Link>
                  </div>
                </div>
              )}

              <form className="card accent-navy stack" onSubmit={submit}>
                <Field label="Token number" htmlFor="code" required hint="Example: IC-017 (letters, a dash and the number)">
                  <input id="code" type="text" className="big-input" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" />
                </Field>
                <Field label="Mobile number" htmlFor="mobile" required hint="The number you used while booking">
                  <div className="input-prefix">
                    <span>+91</span>
                    <input id="mobile" type="tel" inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="98765 43210" />
                  </div>
                </Field>
                {error && <Alert kind="error">{error}</Alert>}
                <button className="btn btn-lg" disabled={busy || !code.trim() || !mobile.trim()}>
                  <Icon name="search" size={20} /> {busy ? 'Searching...' : 'Find my token'}
                </button>
              </form>

              <div className="card info-card faq">
                <h3>Can't find your token?</h3>
                <details>
                  <summary>Where do I find my token number?</summary>
                  <p>It is in the confirmation SMS or email, and on the ticket page you saw right after booking. It looks like IC-017.</p>
                </details>
                <details>
                  <summary>It says no token matches</summary>
                  <p>Check the letters and number, and use the same mobile number you entered while booking. Tokens are valid only for the date they were booked for.</p>
                </details>
                <details>
                  <summary>Can I cancel or change my slot?</summary>
                  <p>Yes, where the service allows it. Open your token and use Reschedule or Cancel while your token is still waiting.</p>
                </details>
                <details>
                  <summary>I lost my token completely</summary>
                  <p>Book a new token, or ask at the office help desk with your name and mobile number.</p>
                </details>
              </div>
            </div>

            <aside className="stack">
              <div className="card info-card">
                <h3>What you will see</h3>
                <div className="stack">
                  <div className="feature">
                    <span className="ico ico-navy"><Icon name="clock" size={22} /></span>
                    <div><h3>Live position</h3><p>People ahead of you and your estimated wait, updated as the queue moves.</p></div>
                  </div>
                  <div className="feature">
                    <span className="ico ico-saffron"><Icon name="megaphone" size={22} /></span>
                    <div><h3>Your counter</h3><p>The moment you are called, your counter number appears on screen.</p></div>
                  </div>
                  <div className="feature">
                    <span className="ico ico-green"><Icon name="bell" size={22} /></span>
                    <div><h3>Alerts</h3><p>Every SMS and email we send about your token is listed on the page.</p></div>
                  </div>
                </div>
              </div>

              <div className="card info-card">
                <h3>Token status guide</h3>
                <ul className="legend-list">
                  <li><span className="badge badge-waiting">Waiting</span> You are in the queue. Stay nearby or follow the page.</li>
                  <li><span className="badge badge-called">Called</span> Go to the counter shown on screen now.</li>
                  <li><span className="badge badge-progress">In progress</span> Your service is being handled.</li>
                  <li><span className="badge badge-done">Completed</span> Service finished. Thank you.</li>
                  <li><span className="badge badge-skipped">Skipped</span> You were not at the counter. Ask the staff to put it back.</li>
                  <li><span className="badge badge-cancelled">Cancelled</span> The token was cancelled and is no longer active.</li>
                </ul>
              </div>
            </aside>
          </div>

          <div className="cta-strip">
            <div>
              <h3>Need a new token?</h3>
              <p>Book in under a minute and skip the physical queue.</p>
            </div>
            <div className="row">
              <Link className="btn" to="/book"><Icon name="ticket" size={18} /> Book a token</Link>
              <Link className="btn btn-ghost" to="/board"><Icon name="monitor" size={18} /> Queue display</Link>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/* Live token view                                                     */

const NOTE_LABEL = {
  confirmation: 'Token confirmed',
  approaching: 'Your turn is near',
  called: 'Called to counter',
  delay: 'Delay notice',
  skipped: 'Token skipped',
  cancelled: 'Token cancelled',
  rescheduled: 'Token rescheduled',
};

export function TrackView() {
  const { trackingId } = useParams();
  const location = useLocation();
  const toast = useToast();
  const { data: t, error, loading, reload } = useFetch(() => api.get(`/public/tokens/${trackingId}`), [trackingId]);
  const [modal, setModal] = useState(null); // 'cancel' | 'reschedule'
  const [copied, setCopied] = useState(false);
  const startPos = useRef(null);
  const lastStatus = useRef(null);

  const connected = useLive(t?.office.id, reload, { pollMs: 20000 });

  // Remember the furthest position so the progress bar moves forward as people ahead are served.
  if (t?.position != null && (startPos.current == null || t.position > startPos.current)) startPos.current = t.position;

  // Alert the citizen the moment the token is called.
  useEffect(() => {
    if (!t) return;
    if (lastStatus.current && lastStatus.current !== 'called' && t.status === 'called') {
      toast.success(`Token ${t.code} - please proceed to ${t.counter?.name || 'your counter'}`);
      try {
        navigator.vibrate?.([300, 120, 300]);
      } catch {
        /* not supported */
      }
    }
    lastStatus.current = t.status;
  }, [t, toast]);

  if (loading && !t) return <Spinner label="Fetching your token..." />;
  if (error && !t) {
    return (
      <div className="page">
        <div className="wrap" style={{ maxWidth: 560 }}>
          <Alert kind="error">{error.message}</Alert>
          <p style={{ marginTop: 16 }}>
            <Link to="/track">Look up a token</Link> · <Link to="/book">Book a new token</Link>
          </p>
        </div>
      </div>
    );
  }

  const link = `${window.location.origin}/track/${t.trackingId}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy the link. Please copy it from the box.');
    }
  };

  const waiting = t.status === 'waiting';
  const pct = t.position != null && startPos.current ? Math.round(((startPos.current - t.position + 1) / startPos.current) * 100) : 0;

  return (
    <div className="page">
      <div className="wrap" style={{ maxWidth: 760 }}>
        {location.state?.booked && (
          <Alert kind="success" icon="check">
            <b>Token booked!</b> We have sent the details to your mobile number{t.email ? ' and email' : ''}. Keep this page open to follow your turn live.
          </Alert>
        )}

        <div className="row between" style={{ margin: '16px 0' }}>
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Your token</h1>
          {waiting && t.isToday && <LiveDot connected={connected} />}
        </div>

        {t.status === 'called' && (
          <div className="call-banner" role="alert" style={{ marginBottom: 16 }}>
            <Icon name="megaphone" size={28} />
            <div>
              It is your turn! Please go to <b>{t.counter?.name || 'your counter'}</b>.
            </div>
          </div>
        )}

        <div className={`ticket ${t.status === 'called' ? 'called' : ''}`}>
          <div className="ticket-top" />
          <div className="ticket-body">
            <div className="row" style={{ justifyContent: 'center', marginBottom: 8 }}>
              <StatusBadge status={t.status} />
              {t.priority && <PriorityBadge />}
            </div>
            <div className="ticket-code">{t.code}</div>
            <p className="ticket-sub">
              <b>{t.service.name}</b>
              <br />
              {t.office.name} · {fmtDate(t.date)}
            </p>
          </div>
          <div className="ticket-tear" />
          {waiting && (
            <div className="ticket-stats">
              <div>
                <b>{t.ahead != null ? t.ahead : '-'}</b>
                <span>People ahead</span>
              </div>
              <div>
                <b>{t.isToday ? (t.noCounter ? '-' : fmtMinutes(t.etaMin)) : fmtDate(t.date, { noWeekday: true })}</b>
                <span>{t.isToday ? 'Est. wait' : 'Scheduled'}</span>
              </div>
              <div>
                <b>{t.position != null ? `#${t.position}` : '-'}</b>
                <span>Queue position</span>
              </div>
            </div>
          )}
          {!waiting && (
            <div className="ticket-stats" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
              <div>
                <b>{t.counter?.name || '-'}</b>
                <span>Counter</span>
              </div>
              <div>
                <b>{fmtTime(t.calledAt)}</b>
                <span>Called at</span>
              </div>
              <div>
                <b>{fmtTime(t.completedAt || t.bookedAt)}</b>
                <span>{t.completedAt ? 'Completed at' : 'Booked at'}</span>
              </div>
            </div>
          )}
        </div>

        {waiting && t.isToday && t.position != null && (
          <div className="card" style={{ marginTop: 16 }}>
            <div className="row between" style={{ marginBottom: 8 }}>
              <b>{t.ahead === 0 ? "You're next!" : `${t.ahead} ahead of you`}</b>
              <span className="small muted">{pct}% of the way</span>
            </div>
            <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress in queue">
              <i style={{ width: `${pct}%` }} />
            </div>
            {t.noCounter && (
              <div style={{ marginTop: 12 }}>
                <Alert kind="warn">No counter is open for this service right now. Your wait time will appear as soon as one opens.</Alert>
              </div>
            )}
            {t.nowServing.length > 0 && (
              <p className="small muted" style={{ margin: '12px 0 0' }}>
                Now serving: {t.nowServing.map((n) => `${n.code} at ${n.counter}`).join(' · ')}
              </p>
            )}
          </div>
        )}
        {waiting && !t.isToday && (
          <div style={{ marginTop: 16 }}>
            <Alert kind="info" icon="calendar">
              This token is for <b>{fmtDate(t.date)}</b>. Your live position will appear on that day once service starts.
            </Alert>
          </div>
        )}
        {t.status === 'in_progress' && (
          <div style={{ marginTop: 16 }}>
            <Alert kind="info">You are being served at {t.counter?.name || 'your counter'}.</Alert>
          </div>
        )}
        {t.status === 'completed' && (
          <div style={{ marginTop: 16 }}>
            <Alert kind="success">Your service is complete. Thank you for using the Digital Queue system.</Alert>
          </div>
        )}
        {t.status === 'skipped' && (
          <div style={{ marginTop: 16 }}>
            <Alert kind="warn">You were not present when called. Please speak to the help desk to be put back in the queue, or book a new token.</Alert>
          </div>
        )}
        {(t.status === 'cancelled' || t.status === 'expired') && (
          <div style={{ marginTop: 16 }}>
            <Alert kind="info">This token is no longer active. <Link to="/book">Book a new token</Link>.</Alert>
          </div>
        )}

        <div className="grid cols-2" style={{ marginTop: 16 }}>
          <div className="card">
            <h3>Details</h3>
            <dl className="kv" style={{ margin: 0 }}>
              <dt>Name</dt>
              <dd>{t.name}</dd>
              <dt>Mobile</dt>
              <dd>{t.mobile}</dd>
              {t.email && (
                <>
                  <dt>Email</dt>
                  <dd>{t.email}</dd>
                </>
              )}
              <dt>Department</dt>
              <dd>{t.department}</dd>
              <dt>Booked</dt>
              <dd>{fmtDateTime(t.bookedAt)}</dd>
            </dl>
          </div>
          <div className="card">
            <h3>Share &amp; manage</h3>
            <div className="copy-row" style={{ marginBottom: 12 }}>
              <input type="text" readOnly value={link} aria-label="Tracking link" onFocus={(e) => e.target.select()} />
              <button className="btn btn-ghost btn-sm" onClick={copy}>
                <Icon name={copied ? 'check' : 'link'} size={16} /> {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="row">
              <button className="btn btn-ghost btn-sm no-print" onClick={() => window.print()}>
                Print ticket
              </button>
              {t.canReschedule && (
                <button className="btn btn-ghost btn-sm" onClick={() => setModal('reschedule')}>
                  <Icon name="calendar" size={16} /> Reschedule
                </button>
              )}
              {t.canCancel && (
                <button className="btn btn-danger btn-sm" onClick={() => setModal('cancel')}>
                  Cancel token
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="card" style={{ marginTop: 16 }}>
          <h3>Notifications sent to you</h3>
          {t.notifications.length === 0 ? (
            <Empty icon="bell">No notifications yet.</Empty>
          ) : (
            <ul className="timeline">
              {t.notifications.map((n, i) => (
                <li key={i}>
                  <span className="ico">
                    <Icon name={n.channel === 'email' ? 'mail' : 'phone'} size={18} />
                  </span>
                  <div>
                    <b>{NOTE_LABEL[n.type] || n.type}</b> <span className="faint small">· {n.channel.toUpperCase()} · {fmtDateTime(n.at)}</span>
                    <div className="muted">{n.message}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {modal === 'cancel' && (
        <ConfirmModal
          title="Cancel this token?"
          message={`Token ${t.code} will be cancelled and your place in the queue will be released. This cannot be undone.`}
          confirmLabel="Yes, cancel token"
          danger
          onClose={() => setModal(null)}
          onConfirm={async () => {
            try {
              await api.post(`/public/tokens/${t.trackingId}/cancel`);
              toast.success('Your token has been cancelled.');
              setModal(null);
              reload();
            } catch (err) {
              toast.error(err.message);
            }
          }}
        />
      )}
      {modal === 'reschedule' && (
        <RescheduleModal
          token={t}
          onClose={() => setModal(null)}
          onDone={() => {
            setModal(null);
            startPos.current = null;
            reload();
          }}
        />
      )}
    </div>
  );
}

function RescheduleModal({ token, onClose, onDone }) {
  const toast = useToast();
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const dates = [];
  for (let d = token.bookingWindow.min; d <= token.bookingWindow.max && dates.length < 31; d = addDaysStr(d, 1)) {
    if (d !== token.date) dates.push(d);
  }

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await api.post(`/public/tokens/${token.trackingId}/reschedule`, { date });
      toast.success('Your token has been rescheduled. You will get a new token number.');
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Reschedule token"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Go back
          </button>
          <button className="btn" onClick={submit} disabled={!date || busy}>
            {busy ? 'Rescheduling...' : 'Confirm new date'}
          </button>
        </>
      }
    >
      <p className="muted" style={{ marginTop: 0 }}>
        Pick a new date for <b>{token.service.name}</b>. Your token number will change to the next free number on that day.
      </p>
      <div className="chips" role="radiogroup" aria-label="New date">
        {dates.map((d) => (
          <button key={d} type="button" role="radio" aria-checked={d === date} className={`chip ${d === date ? 'selected' : ''}`} onClick={() => setDate(d)}>
            {fmtDate(d)}
          </button>
        ))}
      </div>
      {error && (
        <div style={{ marginTop: 14 }}>
          <Alert kind="error">{error}</Alert>
        </div>
      )}
    </Modal>
  );
}