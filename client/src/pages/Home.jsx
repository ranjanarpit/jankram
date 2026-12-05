import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Alert, Empty, Spinner, useFetch } from '../components/ui.jsx';
import { useLive } from '../lib/useLive.js';
import { api } from '../lib/api.js';
import { fmtMinutes, plural, toRoman } from '../lib/format.js';
import { countWaiting, filterDepartments } from '../lib/catalog.js';

const FEATURES = [
  { icon: 'ticket', tone: 'saffron', title: 'Book online', text: 'Pick an office and service and get your token in under a minute.' },
  { icon: 'clock', tone: 'navy', title: 'Live queue status', text: 'See your position and the counter number update in real time.' },
  { icon: 'zap', tone: 'green', title: 'Smart wait estimate', text: 'Wait times are predicted from how fast each service is really moving.' },
  { icon: 'bell', tone: 'saffron', title: 'SMS & email alerts', text: 'Get told when your turn is near, or if a counter changes.' },
];

const STEPS = [
  ['Choose office & service', 'Select the government office and the service you need.'],
  ['Get your token', 'Receive a token number and an estimated waiting time instantly.'],
  ['Track live', 'Follow the queue from home - no need to stand in line.'],
  ['Visit when called', 'Arrive when your turn is near and get served at your counter.'],
];

export default function Home() {
  const [q, setQ] = useState('');
  const stats = useFetch(() => api.get('/public/stats'), []);
  const catalog = useFetch(() => api.get('/public/catalog'), []);
  useLive(null, () => {
    stats.reload();
    catalog.reload();
  }, { pollMs: 20000 });

  const s = stats.data;

  // Flatten office -> category into one list, so each category gets its own card.
  const groups = (catalog.data?.offices || []).flatMap((o) =>
    filterDepartments(o.departments, q).map((d) => {
      const num = o.departments.findIndex((x) => x.id === d.id);
      return { office: o, dept: d, num, all: o.departments[num].services };
    }),
  );
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <p className="hi" style={{ color: '#ffd29a', fontWeight: 600, margin: '0 0 10px' }}>
            कतार से मुक्ति · टोकन ऑनलाइन
          </p>
          <h1>
            Book your token.
            <br />
            <span className="accent">Skip the queue.</span>
          </h1>
          <p className="lead">
            A faster, fairer way to access public services. Book a token online, watch your turn approach in real time and visit the office only when
            it is nearly your turn.
          </p>
          <div className="hero-actions">
            <Link to="/book" className="btn btn-saffron btn-lg">
              <Icon name="ticket" size={20} /> Book a token
            </Link>
            <Link to="/track" className="btn btn-ghost btn-lg">
              <Icon name="search" size={20} /> Track my token
            </Link>
          </div>
          <div className="hero-stats" aria-label="Today at a glance">
            <div className="hero-stat">
              <b>{s ? s.tokensToday : '-'}</b>
              <span>Tokens issued for today</span>
            </div>
            <div className="hero-stat">
              <b>{s ? s.served : '-'}</b>
              <span>Citizens served</span>
            </div>
            <div className="hero-stat">
              <b>{s ? s.waiting : '-'}</b>
              <span>Waiting right now</span>
            </div>
            <div className="hero-stat">
              <b>{s ? s.offices : '-'}</b>
              <span>Offices connected</span>
            </div>
          </div>
        </div>
      </section>

      <section className="features">
        <div className="wrap">
          <div className="grid cols-4">
            {FEATURES.map((f) => (
              <div key={f.title} className="card feature">
                <span className={`ico ico-${f.tone}`}>
                  <Icon name={f.icon} size={22} />
                </span>
                <div>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="page">
        <div className="wrap stack">
          <div className="page-head">
            <div>
              <h2 style={{ margin: 0 }}>Live waiting times today</h2>
              <p>Estimates update automatically as counters serve citizens.</p>
            </div>
            <Link to="/board" className="btn btn-ghost btn-sm">
              <Icon name="monitor" size={16} /> Open queue display
            </Link>
          </div>

          {catalog.loading && !catalog.data && <Spinner />}
          {catalog.error && !catalog.data && <Alert kind="error">{catalog.error.message}</Alert>}
          {catalog.data && catalog.data.offices.length === 0 && <Empty icon="building">No offices are accepting tokens yet.</Empty>}

          {catalog.data && catalog.data.offices.length > 0 && (
            <div className="search-box">
              <Icon name="search" size={18} />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search a service, e.g. passport, PAN, driving licence, scholarship"
                aria-label="Search services"
              />
            </div>
          )}

          {catalog.data?.offices.length === 1 && (
            <p className="small muted" style={{ margin: 0 }}>
              <Icon name="building" size={14} /> {catalog.data.offices[0].name}
              {catalog.data.offices[0].address ? ` · ${catalog.data.offices[0].address}` : ''} · Open {catalog.data.offices[0].openTime}-
              {catalog.data.offices[0].closeTime}
            </p>
          )}

          {/* One card per service category, each listing its services */}
          <div className="grid cols-2 category-grid">
            {groups.map(({ office: o, dept: d, num, all }) => (
              <div key={d.id} className="card accent">
                <div className="office-head">
                  <span className="cat-badge" aria-label={`Category ${num + 1}`}>
                    {num + 1}
                  </span>
                  <div>
                    <h3>{d.name}</h3>
                    <p>
                      {plural(d.services.length, 'service')} · {countWaiting(d.services)} waiting
                      {catalog.data.offices.length > 1 ? ` · ${o.name}` : ''}
                    </p>
                  </div>
                </div>
                {d.services.map((svc) => (
                  <div key={svc.id} className="wait-row">
                    <span className="prefix">{svc.prefix}</span>
                    <div className="grow">
                      <b className="svc-name">
                        <span className="roman">{toRoman(all.findIndex((x) => x.id === svc.id) + 1)}.</span>
                        <span>{svc.name}</span>
                      </b>
                      <span className="small muted">
                        {svc.waiting} waiting · {svc.activeCounters} counter{svc.activeCounters === 1 ? '' : 's'} open
                      </span>
                    </div>
                    <div className="wait-eta">
                      {svc.openToday && svc.remainingToday > 0 ? (
                        <>
                          <b>{svc.activeCounters ? fmtMinutes(svc.estWaitMin) : 'Not started'}</b>
                          <span>est. wait</span>
                        </>
                      ) : (
                        <span className="tag warn">{svc.openToday ? 'Limit reached' : 'Closed today'}</span>
                      )}
                    </div>
                    <Link to={`/book?service=${svc.id}`} className="btn btn-sm btn-ghost">
                      Book
                    </Link>
                  </div>
                ))}
              </div>
            ))}
          </div>
          {catalog.data && q.trim() && groups.length === 0 && <Empty icon="search">No service matches "{q.trim()}". Try a shorter word.</Empty>}
        </div>
      </section>

      <section className="page" style={{ paddingTop: 0 }}>
        <div className="wrap stack">
          <h2 style={{ margin: 0 }}>How it works</h2>
          <div className="steps">
            {STEPS.map(([title, text]) => (
              <div key={title} className="step">
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}