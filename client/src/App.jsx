import { Route, Routes } from 'react-router-dom';
import { RequireRole, SiteShell } from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import Book from './pages/Book.jsx';
import { TrackLookup, TrackView } from './pages/Track.jsx';
import { Board, BoardPicker } from './pages/Board.jsx';
import Login from './pages/Login.jsx';
import NotFound from './pages/NotFound.jsx';
import StaffConsole from './pages/staff/Console.jsx';
import AdminShell from './pages/admin/AdminShell.jsx';
import AdminOverview from './pages/admin/Overview.jsx';
import Setup from './pages/admin/Setup.jsx';
import StaffUsers from './pages/admin/StaffUsers.jsx';
import Reports from './pages/admin/Reports.jsx';
import OwnerCredentials from './pages/owner/Credentials.jsx';

export default function App() {
  return (
    <Routes>
      {/* Full-screen public display board (no site chrome) */}
      <Route path="/board/:officeId" element={<Board />} />

      <Route element={<SiteShell />}>
        <Route index element={<Home />} />
        <Route path="book" element={<Book />} />
        <Route path="track" element={<TrackLookup />} />
        <Route path="track/:trackingId" element={<TrackView />} />
        <Route path="board" element={<BoardPicker />} />
        <Route path="login" element={<Login />} />

        <Route
          path="staff"
          element={
            <RequireRole role="staff">
              <StaffConsole />
            </RequireRole>
          }
        />

        <Route
          path="admin"
          element={
            <RequireRole role="admin">
              <AdminShell />
            </RequireRole>
          }
        >
          <Route index element={<AdminOverview />} />
          <Route path="setup" element={<Setup />} />
          <Route path="staff" element={<StaffUsers />} />
          <Route path="reports" element={<Reports />} />
        </Route>
        
        <Route
          path="owner"
          element={
            <RequireRole role="owner">
              <OwnerCredentials />
            </RequireRole>
          }
        />

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
