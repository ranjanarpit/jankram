import { NavLink, Outlet } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';

export default function AdminShell() {
  return (
    <div className="page">
      <div className="wrap">
        <div className="admin-shell">
          <nav className="side no-print" aria-label="Admin sections">
            <NavLink to="/admin" end>
              <Icon name="chart" size={18} /> Live overview
            </NavLink>
            <NavLink to="/admin/setup">
              <Icon name="building" size={18} /> Offices &amp; services
            </NavLink>
            <NavLink to="/admin/staff">
              <Icon name="users" size={18} /> Staff
            </NavLink>
            <NavLink to="/admin/reports">
              <Icon name="zap" size={18} /> Reports
            </NavLink>
          </nav>
          <div style={{ minWidth: 0 }}>
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  );
}
