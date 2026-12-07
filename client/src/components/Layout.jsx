import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import Icon, { ChakraMark } from './Icon.jsx';
import { Spinner, useToast } from './ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const SIZES = [
  { label: 'A-', value: 14, title: 'Smaller text' },
  { label: 'A', value: 16, title: 'Normal text' },
  { label: 'A+', value: 18, title: 'Larger text' },
];

function TextSize() {
  const [size, setSize] = useState(() => {
    try {
      return Number(localStorage.getItem('dqms_text_size')) || 16;
    } catch {
      return 16;
    }
  });
  useEffect(() => {
    document.documentElement.style.setProperty('--root-size', `${size}px`);
    try {
      localStorage.setItem('dqms_text_size', String(size));
    } catch {
      /* ignore */
    }
  }, [size]);
  return (
    <div className="text-size" role="group" aria-label="Text size">
      <span className="small">Text size</span>
      {SIZES.map((s) => (
        <button key={s.value} type="button" title={s.title} aria-label={s.title} aria-pressed={size === s.value} onClick={() => setSize(s.value)}>
          {s.label}
        </button>
      ))}
    </div>
  );
}

function Header() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [location.pathname]);

  const signOut = async () => {
    try {
      await logout();
      navigate('/');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <header className="site-header">
      <div className="wrap">
        <Link to="/" className="brand" aria-label="JanKram - Digital Queue Management System - home">
          <ChakraMark size={46} />
          <span className="brand-text">
            <span className="brand-hi hi">डिजिटल क्यू प्रबंधन प्रणाली</span>
            <span className="brand-name">JanKram</span>
          </span>
        </Link>

        <button className="btn btn-ghost btn-icon menu-btn" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Icon name={open ? 'x' : 'menu'} />
        </button>

        <nav className={`nav ${open ? 'open' : ''}`} aria-label="Main">
          {user?.role !== 'owner' && (
            <>
              <NavLink to="/" end>
                Home
              </NavLink>
              <NavLink to="/book">
                <Icon name="ticket" size={17} /> Book token
              </NavLink>
              <NavLink to="/track">
                <Icon name="search" size={17} /> Track token
              </NavLink>
              <NavLink to="/board">
                <Icon name="monitor" size={17} /> Queue display
              </NavLink>
            </>
          )}
          {user?.role === 'owner' && (
            <NavLink to="/owner">
              <Icon name="shield" size={17} /> Credential recovery
            </NavLink>
          )}
          {user?.role === 'staff' && (
            <NavLink to="/staff">
              <Icon name="megaphone" size={17} /> Counter console
            </NavLink>
          )}
          {user?.role === 'admin' && (
            <NavLink to="/admin">
              <Icon name="settings" size={17} /> Admin
            </NavLink>
          )}
          {user ? (
            <button type="button" className="nav-link" onClick={signOut}>
              <Icon name="logout" size={17} /> Sign out
            </button>
          ) : (
            <NavLink to="/login">
              <Icon name="shield" size={17} /> Staff login
            </NavLink>
          )}
        </nav>
      </div>
    </header>
  );
}

export function SiteShell() {
  return (
    <div className="site-shell">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <div className="ribbon" />
      <div className="topbar no-print">
        <div className="wrap">
          <span>
            Citizen Services Portal
            <span className="hide-xs">
              <span className="sep" style={{ background: 'rgba(255,255,255,.3)' }} />
              <span className="hi">नागरिक सेवा पोर्टल</span>
            </span>
          </span>
          <TextSize />
        </div>
      </div>
      <Header />
      <main id="main">
        <Outlet />
      </main>
      <footer className="site-footer no-print">
        <div className="wrap">
          <div>
            <b>JanKram · Digital Queue Management System</b>
            <div>Book a token online, track your turn live and get notified - no more standing in line.</div>
          </div>
          <div>
            <Link to="/book">Book token</Link> · <Link to="/track">Track token</Link> · <Link to="/board">Queue display</Link> ·{' '}
            <Link to="/login">Staff login</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
export const homeFor = (role) => (role === 'owner' ? '/owner' : role === 'admin' ? '/admin' : '/staff');
/** Route guard: sends visitors to the login page, and signed-in users to their own area. */
export function RequireRole({ role, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner label="Checking your session..." />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (user.role !== role) return <Navigate to={homeFor(user.role)} replace />;
  return children;
}