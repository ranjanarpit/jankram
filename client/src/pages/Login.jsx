import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Alert, Field } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const SHOW_DEMO = import.meta.env.DEV || import.meta.env.VITE_SHOW_DEMO_LOGINS === 'true';

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const home = (u) => (u.role === 'owner' ? '/owner' : u.role === 'admin' ? '/admin' : '/staff');
  if (user) return <Navigate to={home(user)} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const u = await login(email, password);
      const from = location.state?.from;
      navigate(from && from.startsWith(home(u)) ? from : home(u), { replace: true });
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
          <p className="hi eyebrow">कर्मचारी एवं प्रशासक लॉगिन</p>
          <h1>Staff &amp; admin portal</h1>
          <p className="lead">Sign in to run your counter or manage offices, services and reports.</p>
        </div>
      </section>

      <div className="page pull-up" style={{ paddingTop: 0 }}>
        <div className="wrap stack">
          <div className="login-grid">
        <div className="card accent-navy stack" style={{ height: '100%' }}>
          <div>
            <h1 style={{ fontSize: '1.6rem', margin: 0 }}>Staff &amp; admin sign in</h1>
            <p className="muted" style={{ margin: '6px 0 0' }}>
              For counter operators and office administrators. Citizens do not need an account.
            </p>
          </div>
          <form className="stack" onSubmit={submit}>
            <Field label="Email" htmlFor="email" required>
              <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
            </Field>
            <Field label="Password" htmlFor="password" required>
              <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            {error && <Alert kind="error">{error}</Alert>}
            <button className="btn btn-lg btn-block" disabled={busy || !email || !password}>
              <Icon name="shield" size={20} /> {busy ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
          {SHOW_DEMO && (
            <div className="demo-box">
              <b>Demo accounts</b> (after running <code>npm run seed</code>)
              <div style={{ marginTop: 6 }}>
                Admin: <code>admin@jankram.gov.in</code> / <code>Admin@123</code>
                <br />
                Staff: <code>staff1@jankram.gov.in</code> / <code>Staff@123</code>
              </div>
              <div style={{ marginTop: 8, display: 'flex', gap: 14 }}>
                <button type="button" onClick={() => { setEmail('admin@jankram.gov.in'); setPassword('Admin@123'); }}>
                  Fill admin
                </button>
                <button type="button" onClick={() => { setEmail('staff1@jankram.gov.in'); setPassword('Staff@123'); }}>
                  Fill staff
                </button>
              </div>
            </div>
          )}
        </div>

            <aside className="side-panel">
              <h2>One portal, two roles</h2>
              <p>Your account decides which tools you see after signing in.</p>
              <div className="feature">
                <span className="ico"><Icon name="megaphone" size={22} /></span>
                <div>
                  <h3>Counter operator</h3>
                  <p>Call the next token, start and complete service, skip or recall, and pause your counter for breaks.</p>
                </div>
              </div>
              <div className="feature">
                <span className="ico"><Icon name="settings" size={22} /></span>
                <div>
                  <h3>Administrator</h3>
                  <p>Manage offices, services, counters and staff, issue priority tokens and view queue reports.</p>
                </div>
              </div>
              <div className="feature">
                <span className="ico"><Icon name="shield" size={22} /></span>
                <div>
                  <h3>Role-based access</h3>
                  <p>Each account only reaches the tools meant for its role.</p>
                </div>
              </div>
              <hr />
              <div className="small">
                <b>Forgot your password?</b> Ask your administrator to reset it from the Staff page.
                <br />
                <b>Are you a citizen?</b> You do not need an account: <Link to="/book">book a token</Link> or <Link to="/track">track your token</Link>.
              </div>
            </aside>
          </div>
        </div>
      </div>
    </>
  );
}