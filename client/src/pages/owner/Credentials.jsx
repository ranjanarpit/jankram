import { useMemo, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { Alert, Empty, Field, Modal, Spinner, useFetch, useToast } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';

const when = (d) =>
  d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }) : 'Never';

/** Owner console: the only thing the owner can do is reset another user's email or password. */
export default function OwnerCredentials() {
  const toast = useToast();
  const list = useFetch(() => api.get('/owner/users'), []);
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (list.data || []).filter((u) => !needle || `${u.name} ${u.email} ${u.role}`.toLowerCase().includes(needle));
  }, [list.data, q]);

  return (
    <div className="page">
      <div className="wrap" style={{ maxWidth: 980 }}>
        <div className="page-head">
          <div>
            <h1>Credential recovery</h1>
            <p>Owner access. You can reset anyone&apos;s sign-in email or password. Nothing else is available to this account.</p>
          </div>
        </div>

        <Alert kind="info">
          Resetting credentials signs that user out of every device straight away. Use it if an admin or staff password may have been exposed or changed by someone else.
        </Alert>

        <div className="card flush" style={{ marginTop: 16 }}>
          <div className="card-head" style={{ padding: '18px 22px 0' }}>
            <h2>Admin and staff accounts</h2>
            <input type="text" placeholder="Search name or email" aria-label="Search users" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 240 }} />
          </div>

          {list.loading && !list.data && <Spinner />}
          {list.error && !list.data && (
            <div style={{ padding: 22 }}>
              <Alert kind="error">{list.error.message}</Alert>
            </div>
          )}
          {list.data && rows.length === 0 && <Empty icon="info">No matching accounts.</Empty>}
          {rows.length > 0 && (
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Last credential change</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((u) => (
                    <tr key={u.id} style={u.active ? undefined : { opacity: 0.6 }}>
                      <td>
                        <b>{u.name}</b>
                        {!u.active && <div className="small faint">Inactive</div>}
                      </td>
                      <td>{u.email}</td>
                      <td>
                        <span className={`badge ${u.role === 'admin' ? 'badge-called' : 'badge-closed'}`}>{u.role === 'admin' ? 'Admin' : 'Staff'}</span>
                      </td>
                      <td className="small">{when(u.credentialsChangedAt)}</td>
                      <td>
                        <button className="btn btn-ghost btn-sm" onClick={() => setEditing(u)}>
                          <Icon name="shield" size={14} /> Reset credentials
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {editing && (
        <ResetModal
          user={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            toast.success('Credentials updated. The user has been signed out everywhere.');
            list.reload();
          }}
        />
      )}
    </div>
  );
}

function ResetModal({ user, onClose, onSaved }) {
  const [email, setEmail] = useState(user.email);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const emailChanged = email.trim().toLowerCase() !== user.email;
    if (!emailChanged && !password) return setError('Enter a new email or a new password.');
    if (password && password.length < 8) return setError('The password must be at least 8 characters long.');
    if (password !== confirm) return setError('The two passwords do not match.');
    setBusy(true);
    try {
      const body = {};
      if (emailChanged) body.email = email.trim();
      if (password) body.password = password;
      await api.patch(`/owner/users/${user.id}/credentials`, body);
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Reset credentials - ${user.name}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="reset-form" className="btn" disabled={busy}>
            {busy ? 'Saving...' : 'Save new credentials'}
          </button>
        </>
      }
    >
      <form id="reset-form" className="stack" onSubmit={submit} noValidate>
        {error && <Alert kind="error">{error}</Alert>}
        {user.role === 'admin' && <Alert kind="warn">This is an administrator account. Make sure you are the one changing it.</Alert>}
        <Field label="Email" htmlFor="o-email" hint="Leave as it is to keep the current email.">
          <input id="o-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} pattern="[a-z0-9._%+\-]+@jankram\.gov\.in" title="name@jankram.gov.in" autoComplete="off" />
        </Field>
        <Field label="New password" htmlFor="o-pass" hint="At least 8 characters. Leave empty to keep the current password.">
          <input id="o-pass" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        </Field>
        <Field label="Repeat new password" htmlFor="o-pass2">
          <input id="o-pass2" type={show ? 'text' : 'password'} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        </Field>
        <label className="row" style={{ gap: 8, fontSize: '0.92rem' }}>
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show password
        </label>
      </form>
    </Modal>
  );
}