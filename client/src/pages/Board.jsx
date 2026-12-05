import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Icon, { ChakraMark } from '../components/Icon.jsx';
import { Alert, CounterBadge, Empty, LiveDot, Spinner, useFetch } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { fmtMinutes, fmtTime } from '../lib/format.js';
import { useLive } from '../lib/useLive.js';

/** Office chooser for the public display board. */
export function BoardPicker() {
  const { data, error, loading } = useFetch(() => api.get('/public/catalog'), []);
  const offices = data?.offices || [];
  const sum = (o, k) => o.departments.reduce((a, d) => a + d.services.reduce((b, sv) => b + (sv[k] || 0), 0), 0);
  const svcCount = (o) => o.departments.reduce((a, d) => a + d.services.length, 0);
  return (
    <>
      <section className="hero hero-sm">
        <div className="wrap">
          <p className="hi eyebrow">कतार प्रदर्शन · अभी सेवा में</p>
          <h1>Queue display</h1>
          <p className="lead">See which token each counter is serving right now. Open it full-screen on the waiting-hall TV.</p>
        </div>
      </section>

      <div className="page pull-up" style={{ paddingTop: 0 }}>
        <div className="wrap stack">
          <div className="info-grid">
            <div className="stack">
              {loading && !data && <Spinner />}
              {error && !data && <Alert kind="error">{error.message}</Alert>}
              {data && offices.length === 0 && <Empty icon="building">No offices available.</Empty>}
              {offices.map((o) => (
                <Link key={o.id} to={`/board/${o.id}`} className="card accent-navy office-card">
                  <div className="row between">
                    <div className="office-head" style={{ margin: 0 }}>
                      <span className="ico">
                        <Icon name="monitor" size={22} />
                      </span>
                      <div>
                        <h3>{o.name}</h3>
                        <p>{o.address}</p>
                      </div>
                    </div>
                    <span className="btn btn-sm">Open display</span>
                  </div>
                  <div className="info-chips">
                    <span className="info-chip"><Icon name="clock" size={14} /> {o.openTime} - {o.closeTime}</span>
                    <span className="info-chip warm"><Icon name="users" size={14} /> {sum(o, 'waiting')} waiting now</span>
                    <span className="info-chip cool"><Icon name="ticket" size={14} /> {svcCount(o)} {svcCount(o) === 1 ? 'service' : 'services'}</span>
                  </div>
                </Link>
              ))}

              <div className="card info-card">
                <h3>Setting it up on a TV or kiosk</h3>
                <ol className="num-list">
                  <li><span><b>Open the display</b> for your office in any modern browser on the TV, mini-PC or a casting stick.</span></li>
                  <li><span><b>Go full-screen</b> with F11 (or the browser's full-screen option) so only the board is visible.</span></li>
                  <li><span><b>Turn on Voice</b> once. Browsers need one click before they allow spoken announcements.</span></li>
                  <li><span><b>Leave it running.</b> It updates by itself and reconnects automatically if the network drops.</span></li>
                </ol>
              </div>
            </div>

            <aside className="stack">
              <div className="card info-card">
                <h3>What the display shows</h3>
                <div className="stack">
                  <div className="feature">
                    <span className="ico ico-navy"><Icon name="monitor" size={22} /></span>
                    <div><h3>Counters</h3><p>The token each counter is serving, and whether the counter is open or paused.</p></div>
                  </div>
                  <div className="feature">
                    <span className="ico ico-saffron"><Icon name="users" size={22} /></span>
                    <div><h3>Next in line</h3><p>The upcoming tokens with an estimated wait for each.</p></div>
                  </div>
                  <div className="feature">
                    <span className="ico ico-green"><Icon name="megaphone" size={22} /></span>
                    <div><h3>Recently called</h3><p>The last tokens called, so nobody misses their turn.</p></div>
                  </div>
                </div>
              </div>

              <div className="card info-card">
                <h3>Reading the board</h3>
                <ul className="legend-list">
                  <li><span className="badge badge-open">Open</span> The counter is taking tokens.</li>
                  <li><span className="badge badge-paused">Paused</span> The counter is on a short break.</li>
                  <li><span className="badge badge-closed">Closed</span> The counter is not in service.</li>
                  <li><span className="badge badge-priority">Priority</span> A star beside a token marks priority service (senior citizens, differently-abled visitors, emergencies).</li>
                </ul>
              </div>
            </aside>
          </div>

          <div className="cta-strip">
            <div>
              <h3>Waiting at home?</h3>
              <p>Track your own token from your phone instead of watching the board.</p>
            </div>
            <div className="row">
              <Link className="btn" to="/track"><Icon name="search" size={18} /> Track my token</Link>
              <Link className="btn btn-ghost" to="/book"><Icon name="ticket" size={18} /> Book a token</Link>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

const spell = (code) => code.replace(/-/g, ' ').split('').join(' ');

/** Full-screen display board for the waiting hall. */
export function Board() {
  const { officeId } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(new Date());
  const [flash, setFlash] = useState(null);
  const [voice, setVoice] = useState(false);
  const voiceRef = useRef(false);
  const prev = useRef(null);
  voiceRef.current = voice;

  const load = useCallback(async () => {
    try {
      setData(await api.get(`/public/board/${officeId}`));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [officeId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const announce = useCallback((code, counter) => {
    setFlash(counter);
    setTimeout(() => setFlash((f) => (f === counter ? null : f)), 4500);
    if (voiceRef.current && 'speechSynthesis' in window) {
      try {
        const u = new SpeechSynthesisUtterance(`Token ${spell(code)}, please proceed to ${counter}`);
        u.lang = 'en-IN';
        u.rate = 0.9;
        window.speechSynthesis.speak(u);
      } catch {
        /* speech unavailable */
      }
    }
  }, []);

  const connected = useLive(officeId, load, { pollMs: 15000, onRecall: (p) => announce(p.code, p.counter) });

  // Announce whenever a counter starts showing a new called token.
  useEffect(() => {
    if (!data) return;
    const next = new Map(data.counters.map((c) => [c.id, c.current?.status === 'called' ? c.current.code : null]));
    if (prev.current) {
      for (const c of data.counters) {
        const code = next.get(c.id);
        if (code && prev.current.get(c.id) !== code) announce(code, c.name);
      }
    }
    prev.current = next;
  }, [data, announce]);

  return (
    <div className="board">
      <div className="ribbon" />
      <div className="board-head">
        <div className="row" style={{ gap: 14, flexWrap: 'nowrap' }}>
          <ChakraMark size={52} />
          <div>
            <h1>{data?.office.name || 'Queue display'}</h1>
            <div style={{ color: '#b7c4e6', fontSize: '0.9rem' }}>Now serving · अभी सेवा में</div>
          </div>
        </div>
        <div className="row" style={{ gap: 16 }}>
          <LiveDot connected={connected} />
          <button className="btn btn-ghost btn-sm" onClick={() => setVoice((v) => !v)} aria-pressed={voice}>
            <Icon name="megaphone" size={16} /> Voice {voice ? 'on' : 'off'}
          </button>
          <Link to="/board" className="btn btn-ghost btn-sm">
            Exit
          </Link>
          <div className="clock" aria-label="Current time">
            {now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })}
          </div>
        </div>
      </div>

      {error && !data && (
        <div style={{ padding: '0 28px' }}>
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      {!data && !error && <Spinner />}

      {data && (
        <div className="board-grid">
          <section className="board-panel" aria-label="Counters">
            <h2>Counters</h2>
            <div className="board-counters">
              {data.counters.map((c) => (
                <div key={c.id} className={`board-counter ${flash === c.name ? 'flash' : ''}`}>
                  <div className="cn">{c.name}</div>
                  <div className={`code ${c.current ? '' : 'idle'}`}>{c.current ? c.current.code : c.status === 'open' ? '- - -' : '--'}</div>
                  <div className="svc">{c.current ? c.current.service : ' '}</div>
                  <CounterBadge status={c.status} />
                </div>
              ))}
              {data.counters.length === 0 && <div className="muted">No counters configured.</div>}
            </div>
          </section>

          <div className="stack">
            <section className="board-panel" aria-label="Next in line">
              <h2>Next in line {data.waitingTotal > 0 && <span style={{ opacity: 0.7 }}>· {data.waitingTotal} waiting</span>}</h2>
              <ul className="board-list">
                {data.next.length === 0 && <li className="tail">Nobody is waiting.</li>}
                {data.next.map((t) => (
                  <li key={t.code}>
                    <span className="code">
                      {t.code} {t.priority && <span title="Priority">★</span>}
                    </span>
                    <span className="tail">
                      {t.service} · {fmtMinutes(t.etaMin)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="board-panel" aria-label="Recently called">
              <h2>Recently called</h2>
              <ul className="board-list">
                {data.recent.length === 0 && <li className="tail">No tokens called yet today.</li>}
                {data.recent.map((t) => (
                  <li key={`${t.code}-${t.calledAt}`}>
                    <span className="code">{t.code}</span>
                    <span className="tail">
                      {t.counter} · {fmtTime(t.calledAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}