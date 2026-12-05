import { useState } from 'react';
import ResourceManager from '../../components/ResourceManager.jsx';
import { Alert, Spinner } from '../../components/ui.jsx';
import { idOf, useLookups } from '../../lib/useLookups.js';

const officeOptions = (v, ctx) => ctx.offices.filter((o) => o.active).map((o) => ({ value: o._id, label: o.name }));

const OFFICE_FIELDS = [
  { key: 'name', label: 'Office name', type: 'text', required: true, maxLength: 120, full: true },
  { key: 'code', label: 'Short code', type: 'text', required: true, upper: true, maxLength: 12, hint: 'Unique, e.g. CSC or RTO.' },
  { key: 'address', label: 'Address', type: 'text', maxLength: 240 },
  { key: 'openTime', label: 'Opens at', type: 'time', required: true },
  { key: 'closeTime', label: 'Closes at', type: 'time', required: true },
];

const DEPARTMENT_FIELDS = [
  { key: 'office', label: 'Office', type: 'select', required: true, options: officeOptions },
  { key: 'name', label: 'Department name', type: 'text', required: true, maxLength: 120 },
];

const SERVICE_FIELDS = [
  { key: 'office', label: 'Office', type: 'select', required: true, options: officeOptions, resets: ['department'] },
  {
    key: 'department',
    label: 'Department',
    type: 'select',
    required: true,
    options: (v, ctx) => ctx.departments.filter((d) => d.active && idOf(d.office) === v.office).map((d) => ({ value: d._id, label: d.name })),
    hint: 'Choose the office first.',
  },
  { key: 'name', label: 'Service name', type: 'text', required: true, maxLength: 120 },
  { key: 'prefix', label: 'Token prefix', type: 'text', required: true, upper: true, maxLength: 3, hint: '1-3 letters, e.g. A gives tokens A-001, A-002...' },
  { key: 'avgDurationMin', label: 'Average duration (min)', type: 'number', required: true, min: 1, max: 240, hint: 'Used for wait-time prediction until real data builds up.' },
  { key: 'dailyTokenLimit', label: 'Daily token limit', type: 'number', required: true, min: 1, max: 5000 },
  { key: 'startTime', label: 'Service starts', type: 'time', required: true },
  { key: 'endTime', label: 'Token booking closes', type: 'time', required: true },
  { key: 'allowCancel', label: 'Citizens may cancel their token', type: 'checkbox' },
  { key: 'allowReschedule', label: 'Citizens may reschedule their token', type: 'checkbox' },
];

const COUNTER_FIELDS = [
  { key: 'office', label: 'Office', type: 'select', required: true, options: officeOptions, resets: ['services'] },
  { key: 'name', label: 'Counter name', type: 'text', required: true, maxLength: 40, placeholder: 'Counter 1' },
  {
    key: 'services',
    label: 'Services handled at this counter',
    type: 'multi',
    options: (v, ctx) => ctx.services.filter((s) => s.active && idOf(s.office) === v.office).map((s) => ({ value: s._id, label: `${s.prefix} - ${s.name}` })),
    emptyText: 'Choose an office first (it must have services).',
  },
];

const TABS = [
  ['offices', 'Offices'],
  ['departments', 'Departments'],
  ['services', 'Services'],
  ['counters', 'Counters'],
];

export default function Setup() {
  const [tab, setTab] = useState('offices');
  const lookups = useLookups();

  if (lookups.loading) return <Spinner />;
  if (lookups.error) return <Alert kind="error">{lookups.error.message}</Alert>;

  return (
    <div className="stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.6rem' }}>Offices &amp; services</h1>
          <p>Manage the offices, departments, services and counters citizens see when booking.</p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={`tab ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'offices' && (
        <ResourceManager
          title="Offices"
          noun="Office"
          endpoint="offices"
          fields={OFFICE_FIELDS}
          defaults={{ openTime: '09:30', closeTime: '17:30' }}
          onChanged={lookups.reload}
          columns={[
            { header: 'Office', render: (r) => <b>{r.name}</b> },
            { header: 'Code', render: (r) => r.code },
            { header: 'Address', render: (r) => r.address || '-' },
            { header: 'Hours', render: (r) => `${r.openTime} - ${r.closeTime}` },
          ]}
        />
      )}
      {tab === 'departments' && (
        <ResourceManager
          title="Departments"
          noun="Department"
          endpoint="departments"
          fields={DEPARTMENT_FIELDS}
          ctx={lookups}
          onChanged={lookups.reload}
          columns={[
            { header: 'Department', render: (r) => <b>{r.name}</b> },
            { header: 'Office', render: (r) => r.office?.name || '-' },
          ]}
        />
      )}
      {tab === 'services' && (
        <ResourceManager
          title="Services"
          noun="Service"
          endpoint="services"
          fields={SERVICE_FIELDS}
          ctx={lookups}
          defaults={{ avgDurationMin: 10, dailyTokenLimit: 100, startTime: '09:30', endTime: '17:00', allowCancel: true, allowReschedule: true }}
          onChanged={lookups.reload}
          columns={[
            { header: 'Service', render: (r) => (<><span className="tag">{r.prefix}</span> <b>{r.name}</b></>) },
            { header: 'Department', render: (r) => r.department?.name || '-' },
            { header: 'Office', render: (r) => r.office?.name || '-' },
            { header: 'Avg. min', className: 'num', render: (r) => r.avgDurationMin },
            { header: 'Daily limit', className: 'num', render: (r) => r.dailyTokenLimit },
            { header: 'Timings', render: (r) => `${r.startTime} - ${r.endTime}` },
          ]}
        />
      )}
      {tab === 'counters' && (
        <ResourceManager
          title="Counters"
          noun="Counter"
          endpoint="counters"
          fields={COUNTER_FIELDS}
          ctx={lookups}
          onChanged={lookups.reload}
          columns={[
            { header: 'Counter', render: (r) => <b>{r.name}</b> },
            { header: 'Office', render: (r) => r.office?.name || '-' },
            { header: 'Services', render: (r) => (r.services?.length ? r.services.map((s) => s.prefix).join(', ') : <span className="faint">none</span>) },
          ]}
        />
      )}
    </div>
  );
}
