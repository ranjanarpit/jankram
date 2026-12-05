import { useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { Alert, CounterBadge, Empty, Kpi, LiveDot, PriorityBadge, Spinner, StatusBadge, useFetch, useToast } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { fmtMinutes, fmtTime, plural } from '../../lib/format.js';
import { useLive } from '../../lib/useLive.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function StaffConsole() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload } = useFetch(() => api.get('/staff/dashboard'), []);
  const [busy, setBusy] = useState('');
  const [local, setLocal] = useState(null);

  const d = local || data;
  const connected = useLive(d?.counter.office.id, async () => {
    await reload();
    setLocal(null);
  }, { pollMs: 15000 });

  const act = async (key, fn, okMsg) => {
    if (busy) return;
    setBusy(key);
    try {
      const fresh = await fn();
      setLocal(fresh);
      if (okMsg) toast.success(okMsg);
    } catch (err) {
      toast.error(err.message);
      reload();
      setLocal(null);
    } finally {
      setBusy('');
    }
  };

  if (loading && !d) return <Spinner label="Loading your counter..." />;
  if (error && !d) {
    return (
      <div className="page">
        <div className="wrap" style={{ maxWidth: 640 }}>
          <Alert kind="error">{error.message}</Alert>
        </div>
      </div>
    );
  }

  const { counter, current, waiting, skipped, stats } = d;
  const closed = counter.status === 'closed';
  const paused = counter.status === 'paused';
  const post = (path) => () => api.post(`/staff${path}`);

  return (
    <div className="page">
      <div className="wrap stack">
        <div className="page-head">
          <div>
            <h1 style={{ margin: 0 }}>
              {counter.name} <CounterBadge status={counter.status} />
            </h1>
            <p>
              {counter.office.name} · Signed in as {user.name} · Handles {counter.services.map((s) => s.name).join(', ') || 'no services'}
            </p>
          </div>
          <div className="row">
            <LiveDot connected={connected} />
            {closed && (
              <button className="btn btn-green" disabled={Boolean(busy)} onClick={() => act('open', post('/counter/open'), 'Counter opened.')}>
                <Icon name="play" size={16} /> Open counter
              </button>
            )}
            {counter.status === 'open' && (
              <button className="btn btn-ghost" disabled={Boolean(busy)} onClick={() => act('pause', post('/counter/pause'), 'Counter paused - citizens are notified of the delay.')}>
                <Icon name="pause" size={16} /> Pause (break)
              </button>
            )}
            {paused && (
              <button className="btn btn-green" disabled={Boolean(busy)} onClick={() => act('resume', post('/counter/resume'), 'Counter resumed.')}>
                <Icon name="play" size={16} /> Resume
              </button>
            )}
            {!closed && (
              <button className="btn btn-danger" disabled={Boolean(busy)} onClick={() => act('close', post('/counter/close'), 'Counter closed.')}>
                Close counter
              </button>
            )}
          </div>
        </div>

        <div className="grid cols-4">
          <Kpi label="Waiting for you" value={d.waitingTotal} tone="navy" />
          <Kpi label="Served today" value={stats.served} tone="green" />
          <Kpi label="Skipped today" value={stats.skipped} tone="saffron" />
          <Kpi label="Avg. service time" value={stats.avgServiceMin != null ? fmtMinutes(stats.avgServiceMin) : '-'} tone="navy" />
        </div>

        {closed && <Alert kind="warn">This counter is closed. Open it to start calling tokens.</Alert>}
        {paused && <Alert kind="warn">The counter is paused. Citizens in the queue have been informed. Resume when you are back.</Alert>}

        <div className="console">
          <div className="card accent-navy">
            <div className={`now-serving ${current ? '' : 'idle'}`}>
              <div className="label" style={{ marginBottom: 6 }}>
                {current ? 'Now serving' : 'No token at the counter'}
              </div>
              <div className="code">{current ? current.code : '---'}</div>
              {current ? (
                <>
                  <div className="who">{current.name}</div>
                  <div className="muted small">
                    {current.service} · {current.mobile}
                  </div>
                  <div className="row" style={{ justifyContent: 'center', marginTop: 10 }}>
                    <StatusBadge status={current.status} />
                    {current.priority && <PriorityBadge reason={current.priorityReason} />}
                    <span className="small muted">
                      Called {fmtTime(current.calledAt)}
                      {current.waitedMin != null && ` · waited ${fmtMinutes(current.waitedMin)}`}
                    </span>
                  </div>
                  {current.priority && current.priorityReason && <p className="small" style={{ margin: '10px 0 0' }}>Priority reason: <b>{current.priorityReason}</b></p>}
                  <div className="btn-row">
                    {current.status === 'called' && (
                      <button className="btn btn-green btn-lg" disabled={Boolean(busy)} onClick={() => act('start', post(`/tokens/${current.id}/start`))}>
                        <Icon name="play" size={18} /> Start service
                      </button>
                    )}
                    <button className="btn btn-lg" disabled={Boolean(busy)} onClick={() => act('complete', post(`/tokens/${current.id}/complete`), `${current.code} completed.`)}>
                      <Icon name="check" size={18} /> Complete
                    </button>
                    {current.status === 'called' && (
                      <button className="btn btn-ghost" disabled={Boolean(busy)} onClick={() => act('recall', post(`/tokens/${current.id}/recall`), 'Announced again.')}>
                        <Icon name="megaphone" size={16} /> Recall{current.recalls ? ` (${current.recalls})` : ''}
                      </button>
                    )}
                    <button className="btn btn-danger" disabled={Boolean(busy)} onClick={() => act('skip', post(`/tokens/${current.id}/skip`), `${current.code} skipped.`)}>
                      <Icon name="skip" size={16} /> Skip
                    </button>
                  </div>
                </>
              ) : (
                <div className="btn-row">
                  <button
                    className="btn btn-saffron btn-lg"
                    disabled={Boolean(busy) || closed || paused || d.waitingTotal === 0}
                    onClick={() => act('next', post('/call-next'))}
                  >
                    <Icon name="megaphone" size={20} /> Call next token
                  </button>
                </div>
              )}
              {!current && d.waitingTotal === 0 && !closed && <p className="muted small" style={{ marginTop: 14 }}>The queue is empty. New tokens will appear here automatically.</p>}
            </div>
          </div>

          <div className="stack">
            <div className="card">
              <div className="card-head">
                <h3>Up next ({d.waitingTotal})</h3>
                <span className="small muted">Priority first, then first-come-first-served</span>
              </div>
              {waiting.length === 0 ? (
                <Empty icon="users">Nobody is waiting for your services.</Empty>
              ) : (
                <ul className="queue-list">
                  {waiting.map((t) => (
                    <li key={t.id}>
                      <span className="pos">{t.queuePos}</span>
                      <span className="code">{t.code}</span>
                      <span className="grow small muted">{t.service}</span>
                      {t.priority && <PriorityBadge reason={t.priorityReason} />}
                      <span className="small faint">{plural(t.waitedMin, 'min')}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card">
              <div className="card-head">
                <h3>Skipped tokens</h3>
              </div>
              {skipped.length === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>No skipped tokens.</p>
              ) : (
                <ul className="queue-list" style={{ maxHeight: 220 }}>
                  {skipped.map((t) => (
                    <li key={t.id}>
                      <span className="code">{t.code}</span>
                      <span className="grow small muted">
                        {t.service} · skipped {fmtTime(t.skippedAt)}
                      </span>
                      <button className="btn btn-ghost btn-sm" disabled={Boolean(busy)} onClick={() => act(`rq${t.id}`, post(`/tokens/${t.id}/requeue`), `${t.code} is back in the queue.`)}>
                        Put back
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
