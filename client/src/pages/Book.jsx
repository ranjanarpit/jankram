import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Alert, Empty, Field, Spinner, useFetch } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { addDaysStr, fmtDate, fmtMinutes, plural } from '../lib/format.js';
import { filterDepartments } from '../lib/catalog.js';

const STEPS = ['Service', 'Date', 'Your details'];
const MOBILE_RE = /^[6-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const cleanMobile = (m) => m.replace(/[\s\-()]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, '');

export default function Book() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { data: catalog, error, loading, reload } = useFetch(() => api.get('/public/catalog'), []);

  const [step, setStep] = useState(1);
  const [officeId, setOfficeId] = useState('');
  const [serviceId, setServiceId] = useState(params.get('service') || '');
  const [q, setQ] = useState('');
  const [date, setDate] = useState('');
  const [form, setForm] = useState({ name: '', mobile: '', email: '' });
  const [avail, setAvail] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);

  const offices = catalog?.offices || [];
  const office = offices.find((o) => o.id === officeId);
  const allServices = useMemo(() => offices.flatMap((o) => o.departments.flatMap((d) => d.services.map((s) => ({ ...s, officeId: o.id })))), [offices]);
  const service = allServices.find((s) => s.id === serviceId);
  const departments = useMemo(() => filterDepartments(office?.departments || [], q), [office, q]);
  const selectedDeptId = office?.departments.find((d) => d.services.some((s) => s.id === serviceId))?.id;

  // Default office (or the office of a pre-selected service from the home page)
  useEffect(() => {
    if (!catalog || officeId) return;
    const pre = allServices.find((s) => s.id === serviceId);
    setOfficeId(pre?.officeId || catalog.offices[0]?.id || '');
    if (serviceId && !pre) setServiceId('');
  }, [catalog, allServices, officeId, serviceId]);

  const dates = useMemo(() => {
    if (!catalog) return [];
    const out = [];
    for (let d = catalog.today; d <= catalog.maxDate && out.length < 31; d = addDaysStr(d, 1)) out.push(d);
    return out;
  }, [catalog]);

  // Pick a sensible default date whenever the service changes
  useEffect(() => {
    if (!catalog || !service) return;
    setDate((cur) => (cur && (cur !== catalog.today || service.openToday) ? cur : service.openToday ? catalog.today : addDaysStr(catalog.today, 1)));
  }, [catalog, service]);

  // Remaining capacity for the chosen date
  useEffect(() => {
    if (!serviceId || !date) return undefined;
    let alive = true;
    setAvail(null);
    api
      .get(`/public/availability?serviceId=${serviceId}&date=${date}`)
      .then((r) => alive && setAvail(r))
      .catch(() => alive && setAvail(null));
    return () => {
      alive = false;
    };
  }, [serviceId, date]);

  const setField = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((er) => ({ ...er, [k]: undefined }));
  };

  const validate = () => {
    const er = {};
    if (form.name.trim().replace(/\s+/g, ' ').length < 2) er.name = 'Enter your full name.';
    if (!MOBILE_RE.test(cleanMobile(form.mobile))) er.mobile = 'Enter a valid 10-digit mobile number.';
    if (form.email.trim() && !EMAIL_RE.test(form.email.trim())) er.email = 'Enter a valid email address or leave it blank.';
    setErrors(er);
    return Object.keys(er).length === 0;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setBusy(true);
    setSubmitError('');
    try {
      const view = await api.post('/public/tokens', {
        serviceId,
        date,
        name: form.name,
        mobile: cleanMobile(form.mobile),
        email: form.email,
      });
      try {
        localStorage.setItem('dqms_recent_token', JSON.stringify({ trackingId: view.trackingId, code: view.code, date: view.date }));
      } catch {
        /* storage unavailable */
      }
      navigate(`/track/${view.trackingId}`, { state: { booked: true } });
    } catch (err) {
      setSubmitError(err.message);
      reload();
    } finally {
      setBusy(false);
    }
  };

  const soldOut = avail && avail.remaining <= 0;
  const canNextFromDate = Boolean(date) && !soldOut && avail !== null;

  return (
    <div className="page">
      <div className="wrap stack">
        <div className="page-head">
          <div>
            <h1 style={{ margin: 0 }}>Book a token</h1>
            <p>Three quick steps. You will get your token number and estimated wait immediately.</p>
          </div>
        </div>

        {loading && !catalog && <Spinner />}
        {error && !catalog && <Alert kind="error">{error.message}</Alert>}
        {catalog && offices.length === 0 && <Empty icon="building">No offices are accepting tokens right now. Please check back later.</Empty>}

        {catalog && offices.length > 0 && (
          <div className="split">
            <div className="card">
              <ol className="wizard-steps" style={{ listStyle: 'none', padding: 0, margin: '0 0 20px' }} aria-label="Progress">
                {STEPS.map((label, i) => {
                  const n = i + 1;
                  return (
                    <li key={label} style={{ display: 'contents' }}>
                      <span className={`wizard-step ${step === n ? 'active' : step > n ? 'done' : ''}`} aria-current={step === n ? 'step' : undefined}>
                        <span className="n">{step > n ? <Icon name="check" size={14} /> : n}</span>
                        {label}
                      </span>
                      {n < STEPS.length && <span className="wizard-sep" />}
                    </li>
                  );
                })}
              </ol>

              {/* Step 1 - office and service */}
              {step === 1 && (
                <div className="stack">
                  {offices.length > 1 && (
                    <div>
                      <div className="label" style={{ marginBottom: 8 }}>
                        Office
                      </div>
                      <div className="chips" role="radiogroup" aria-label="Office">
                        {offices.map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            role="radio"
                            aria-checked={o.id === officeId}
                            className={`chip ${o.id === officeId ? 'selected' : ''}`}
                            onClick={() => {
                              setOfficeId(o.id);
                              if (service && service.officeId !== o.id) setServiceId('');
                            }}
                          >
                            {o.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="search-box">
                    <Icon name="search" size={18} />
                    <input
                      type="search"
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Search a service, e.g. passport, PAN, driving licence"
                      aria-label="Search services"
                    />
                  </div>
                  {departments.length === 0 && <div className="cat-count">No service matches "{q.trim()}". Try a shorter word.</div>}
                  <div>
                    {departments.map((d) => (
                      <details key={d.id} className="cat" open={q.trim() || d.id === selectedDeptId ? true : undefined}>
                        <summary>
                          <span className="cat-num">{(office?.departments.findIndex((x) => x.id === d.id) ?? 0) + 1}</span>
                          <span className="cat-title">
                            {d.name}
                            <small>{plural(d.services.length, 'service')}</small>
                          </span>
                        </summary>
                        <div className="cat-body service-list">
                          {d.services.map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              className={`service-card ${s.id === serviceId ? 'selected' : ''}`}
                              aria-pressed={s.id === serviceId}
                              onClick={() => setServiceId(s.id)}
                            >
                              <span className="prefix">{s.prefix}</span>
                              <span>
                                <h4>{s.name}</h4>
                                <span className="meta">
                                  <span>
                                    <Icon name="clock" size={14} /> ~{s.avgDurationMin} min each
                                  </span>
                                  <span>
                                    <Icon name="users" size={14} /> {s.waiting} waiting
                                  </span>
                                  {s.openToday && s.activeCounters > 0 && <span>Wait ~{fmtMinutes(s.estWaitMin)}</span>}
                                  {!s.openToday && <span className="tag warn">Closed today</span>}
                                </span>
                              </span>
                            </button>
                          ))}
                        </div>
                      </details>
                    ))}
                  </div>
                  <div className="row between">
                    <span className="small muted">{service ? `Selected: ${service.name}` : 'Choose a service to continue'}</span>
                    <button className="btn" disabled={!service} onClick={() => setStep(2)}>
                      Next: choose date
                    </button>
                  </div>
                </div>
              )}

              {/* Step 2 - date */}
              {step === 2 && service && (
                <div className="stack">
                  <div>
                    <div className="label" style={{ marginBottom: 8 }}>
                      Choose a date
                    </div>
                    <div className="chips" role="radiogroup" aria-label="Date">
                      {dates.map((d) => {
                        const closedToday = d === catalog.today && !service.openToday;
                        return (
                          <button
                            key={d}
                            type="button"
                            role="radio"
                            aria-checked={d === date}
                            disabled={closedToday}
                            className={`chip ${d === date ? 'selected' : ''}`}
                            onClick={() => setDate(d)}
                            title={closedToday ? 'Booking for today has closed' : undefined}
                          >
                            {d === catalog.today ? 'Today' : fmtDate(d)}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {avail && !soldOut && (
                    <Alert kind="info" icon="ticket">
                      <b>{avail.remaining}</b> of {avail.limit} tokens are still available for {fmtDate(date)}.
                    </Alert>
                  )}
                  {soldOut && <Alert kind="warn">All tokens for {fmtDate(date)} are booked. Please choose another date.</Alert>}
                  {date !== catalog.today && date && (
                    <p className="small muted" style={{ margin: 0 }}>
                      Advance bookings join the live queue when service starts at {service.startTime} on the chosen day.
                    </p>
                  )}

                  <div className="row between">
                    <button className="btn btn-ghost" onClick={() => setStep(1)}>
                      Back
                    </button>
                    <button className="btn" disabled={!canNextFromDate} onClick={() => setStep(3)}>
                      Next: your details
                    </button>
                  </div>
                </div>
              )}

              {/* Step 3 - details */}
              {step === 3 && service && (
                <form className="stack" onSubmit={submit} noValidate>
                  <div className="form-grid">
                    <Field label="Full name" required htmlFor="name" className="full">
                      <input id="name" type="text" autoComplete="name" value={form.name} onChange={setField('name')} aria-invalid={Boolean(errors.name)} />
                      {errors.name && <span className="hint" style={{ color: 'var(--red)' }}>{errors.name}</span>}
                    </Field>
                    <Field label="Mobile number" required htmlFor="mobile" hint="Token updates are sent to this number by SMS.">
                      <div className="input-prefix">
                        <span>+91</span>
                        <input
                          id="mobile"
                          type="tel"
                          inputMode="numeric"
                          autoComplete="tel-national"
                          placeholder="98765 43210"
                          value={form.mobile}
                          onChange={setField('mobile')}
                          aria-invalid={Boolean(errors.mobile)}
                        />
                      </div>
                      {errors.mobile && <span className="hint" style={{ color: 'var(--red)' }}>{errors.mobile}</span>}
                    </Field>
                    <Field label="Email (optional)" htmlFor="email" hint="We will also email you updates.">
                      <input id="email" type="email" autoComplete="email" value={form.email} onChange={setField('email')} aria-invalid={Boolean(errors.email)} />
                      {errors.email && <span className="hint" style={{ color: 'var(--red)' }}>{errors.email}</span>}
                    </Field>
                  </div>
                  {submitError && <Alert kind="error">{submitError}</Alert>}
                  <div className="row between">
                    <button type="button" className="btn btn-ghost" onClick={() => setStep(2)} disabled={busy}>
                      Back
                    </button>
                    <button type="submit" className="btn btn-saffron btn-lg" disabled={busy}>
                      <Icon name="ticket" size={20} /> {busy ? 'Booking...' : 'Get my token'}
                    </button>
                  </div>
                </form>
              )}
            </div>

            <aside className="card accent-green sticky" aria-label="Booking summary">
              <h3>Your booking</h3>
              <div className="summary-line">
                <span>Office</span>
                <span>{office?.name || '-'}</span>
              </div>
              <div className="summary-line">
                <span>Service</span>
                <span>{service?.name || '-'}</span>
              </div>
              <div className="summary-line">
                <span>Date</span>
                <span>{date ? (date === catalog.today ? 'Today' : fmtDate(date)) : '-'}</span>
              </div>
              {service && date === catalog.today && service.openToday && (
                <div className="summary-line">
                  <span>Expected wait</span>
                  <span>{service.activeCounters ? fmtMinutes(service.estWaitMin) : 'When a counter opens'}</span>
                </div>
              )}
              <div className="divider" />
              <p className="small muted" style={{ margin: 0 }}>
                Already have a token? <Link to="/track">Track it here</Link>. Keep your token number and mobile number handy.
              </p>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}