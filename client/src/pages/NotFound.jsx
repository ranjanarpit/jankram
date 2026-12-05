import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="page">
      <div className="wrap center" style={{ maxWidth: 520 }}>
        <div className="ticket-code" style={{ fontSize: '4.5rem' }}>
          404
        </div>
        <h2>This page could not be found</h2>
        <p className="muted">The link may be incorrect or the page may have moved.</p>
        <Link to="/" className="btn">
          Back to home
        </Link>
      </div>
    </div>
  );
}
