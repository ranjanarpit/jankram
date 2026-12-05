import ResourceManager from '../../components/ResourceManager.jsx';
import { Alert, Spinner } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { idOf, useLookups } from '../../lib/useLookups.js';

const isStaff = (v) => v.role === 'staff';

const FIELDS = [
  { key: 'name', label: 'Full name', type: 'text', required: true, maxLength: 80 },
  {
    key: 'email',
    label: 'Email (sign-in)',
    type: 'email',
    required: true,
    autoComplete: 'off',
    placeholder: 'name@jankram.gov.in',
    pattern: '[A-Za-z0-9._%+\\-]+@jankram\\.gov\\.in',
    title: 'Use the format name@jankram.gov.in',
    hint: 'Must end with @jankram.gov.in',
  },
  {
    key: 'role',
    label: 'Role',
    type: 'select',
    required: true,
    options: () => [
      { value: 'staff', label: 'Counter operator' },
      { value: 'admin', label: 'Administrator' },
    ],
    resets: ['office', 'counter'],
  },
  { key: 'password', label: 'Password', type: 'password', required: true, hint: 'At least 8 characters.' },
  {
    key: 'office',
    label: 'Office',
    type: 'select',
    show: isStaff,
    options: (v, ctx) => ctx.offices.filter((o) => o.active).map((o) => ({ value: o._id, label: o.name })),
    resets: ['counter'],
  },
  {
    key: 'counter',
    label: 'Assigned counter',
    type: 'select',
    show: isStaff,
    options: (v, ctx) => ctx.counters.filter((c) => c.active && (!v.office || idOf(c.office) === v.office)).map((c) => ({ value: c._id, label: `${c.name}${v.office ? '' : ` (${c.office?.name})`}` })),
    hint: 'Operators see and serve the tokens of this counter.',
  },
];

export default function StaffUsers() {
  const { user } = useAuth();
  const lookups = useLookups();
  if (lookups.loading) return <Spinner />;
  if (lookups.error) return <Alert kind="error">{lookups.error.message}</Alert>;

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.6rem' }}>Staff &amp; administrators</h1>
          <p>Create counter operator accounts and assign them to counters. Role-based access keeps each person to their own area.</p>
        </div>
      </div>
      <ResourceManager
        title="Accounts"
        noun="User"
        endpoint="users"
        fields={FIELDS}
        ctx={lookups}
        defaults={{ role: 'staff' }}
        canDeactivate={(row) => row._id !== user.id}
        addLabel="Add account"
        columns={[
          { header: 'Name', render: (r) => <b>{r.name}</b> },
          { header: 'Email', render: (r) => r.email },
          { header: 'Role', render: (r) => (r.role === 'admin' ? <span className="tag ok">Admin</span> : <span className="tag">Operator</span>) },
          { header: 'Office', render: (r) => r.office?.name || '-' },
          { header: 'Counter', render: (r) => r.counter?.name || '-' },
        ]}
      />
    </div>
  );
}