import { useState } from 'react';
import Icon from './Icon.jsx';
import { Alert, ConfirmModal, Empty, Field, Modal, Spinner, useFetch, useToast } from './ui.jsx';
import { api } from '../lib/api.js';

/*
 * Generic admin CRUD table + form.
 *
 * fields: [{ key, label, type, required, options(values, ctx), hint, full, show(values), resets: [keys to clear when this changes],
 *            placeholder, min, max, upper, autoComplete }]
 *   type: text | number | time | password | email | select | checkbox | multi
 * columns: [{ header, render(row), className }]
 */

const idOf = (v) => (v && typeof v === 'object' ? v._id : v);

function initialValues(fields, item, defaults) {
  const out = {};
  for (const f of fields) {
    if (f.type === 'password') out[f.key] = '';
    else if (item) out[f.key] = f.type === 'multi' ? (item[f.key] || []).map(idOf) : f.type === 'select' ? idOf(item[f.key]) || '' : item[f.key] ?? '';
    else out[f.key] = defaults[f.key] ?? (f.type === 'multi' ? [] : f.type === 'checkbox' ? false : '');
  }
  return out;
}

export default function ResourceManager({ title, noun, endpoint, query = '', columns, fields, defaults = {}, ctx = {}, onChanged, addLabel, emptyText, canDeactivate }) {
  const toast = useToast();
  const list = useFetch(() => api.get(`/admin/${endpoint}${query}`), [endpoint, query]);
  const [editing, setEditing] = useState(null); // null | { item } (item null = new)
  const [confirm, setConfirm] = useState(null);

  const changed = () => {
    list.reload();
    onChanged?.();
  };

  const toggleActive = async (row) => {
    try {
      if (row.active) await api.del(`/admin/${endpoint}/${row._id}`);
      else await api.put(`/admin/${endpoint}/${row._id}`, { active: true });
      toast.success(row.active ? `${noun} deactivated.` : `${noun} activated.`);
      changed();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="card flush">
      <div className="card-head" style={{ padding: '18px 22px 0' }}>
        <h2>{title}</h2>
        <button className="btn btn-sm" onClick={() => setEditing({ item: null })}>
          <Icon name="plus" size={16} /> {addLabel || `Add ${noun.toLowerCase()}`}
        </button>
      </div>

      {list.loading && !list.data && <Spinner />}
      {list.error && !list.data && (
        <div style={{ padding: 22 }}>
          <Alert kind="error">{list.error.message}</Alert>
        </div>
      )}
      {list.data && list.data.length === 0 && <Empty icon="info">{emptyText || `No ${noun.toLowerCase()} records yet.`}</Empty>}
      {list.data && list.data.length > 0 && (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.header} className={c.className}>
                    {c.header}
                  </th>
                ))}
                <th>Status</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {list.data.map((row) => (
                <tr key={row._id} style={row.active ? undefined : { opacity: 0.6 }}>
                  {columns.map((c) => (
                    <td key={c.header} className={c.className}>
                      {c.render(row)}
                    </td>
                  ))}
                  <td>
                    <span className={`badge ${row.active ? 'badge-open' : 'badge-closed'}`}>{row.active ? 'Active' : 'Inactive'}</span>
                  </td>
                  <td>
                    <div className="actions">
                      <button className="btn btn-ghost btn-sm" onClick={() => setEditing({ item: row })}>
                        <Icon name="edit" size={14} /> Edit
                      </button>
                      {row.active ? (
                        (!canDeactivate || canDeactivate(row)) && (
                          <button className="btn btn-danger btn-sm" onClick={() => setConfirm(row)}>
                            Deactivate
                          </button>
                        )
                      ) : (
                        <button className="btn btn-ghost btn-sm" onClick={() => toggleActive(row)}>
                          Activate
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <RecordModal
          noun={noun}
          endpoint={endpoint}
          fields={fields}
          ctx={ctx}
          item={editing.item}
          defaults={defaults}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            changed();
          }}
        />
      )}
      {confirm && (
        <ConfirmModal
          title={`Deactivate ${noun.toLowerCase()}?`}
          message={`"${confirm.name}" will no longer be available for new tokens or sign-ins. Existing records and reports are kept, and you can activate it again later.`}
          confirmLabel="Deactivate"
          danger
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            await toggleActive(confirm);
            setConfirm(null);
          }}
        />
      )}
    </div>
  );
}

function RecordModal({ noun, endpoint, fields, ctx, item, defaults, onClose, onSaved }) {
  const toast = useToast();
  const [values, setValues] = useState(() => initialValues(fields, item, defaults));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (f, v) =>
    setValues((cur) => {
      const next = { ...cur, [f.key]: v };
      for (const k of f.resets || []) {
        const target = fields.find((x) => x.key === k);
        next[k] = target?.type === 'multi' ? [] : '';
      }
      return next;
    });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = {};
      for (const f of fields) {
        if (f.show && !f.show(values)) continue;
        let v = values[f.key];
        if (f.type === 'password' && !v) continue;
        if (f.type === 'number') v = v === '' ? undefined : Number(v);
        payload[f.key] = v;
      }
      if (item) await api.put(`/admin/${endpoint}/${item._id}`, payload);
      else await api.post(`/admin/${endpoint}`, payload);
      toast.success(`${noun} ${item ? 'updated' : 'created'}.`);
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`${item ? 'Edit' : 'Add'} ${noun.toLowerCase()}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="record-form" className="btn" disabled={busy}>
            {busy ? 'Saving...' : 'Save'}
          </button>
        </>
      }
    >
      <form id="record-form" onSubmit={submit} className="form-grid">
        {fields.map((f) => {
          if (f.show && !f.show(values)) return null;
          const id = `f-${f.key}`;
          const full = f.full || f.type === 'multi' || f.type === 'checkbox';

          if (f.type === 'checkbox') {
            return (
              <label key={f.key} className="check full" htmlFor={id}>
                <input id={id} type="checkbox" checked={Boolean(values[f.key])} onChange={(e) => set(f, e.target.checked)} />
                {f.label}
              </label>
            );
          }

          if (f.type === 'multi') {
            const options = f.options(values, ctx);
            return (
              <Field key={f.key} label={f.label} hint={f.hint} className="full">
                {options.length === 0 ? (
                  <span className="small muted">{f.emptyText || 'Nothing to choose from yet.'}</span>
                ) : (
                  <div className="checks">
                    {options.map((o) => (
                      <label key={o.value} className="check">
                        <input
                          type="checkbox"
                          checked={values[f.key].includes(o.value)}
                          onChange={(e) => set(f, e.target.checked ? [...values[f.key], o.value] : values[f.key].filter((x) => x !== o.value))}
                        />
                        {o.label}
                      </label>
                    ))}
                  </div>
                )}
              </Field>
            );
          }

          return (
            <Field key={f.key} label={f.label} required={f.required && !(f.type === 'password' && item)} hint={f.type === 'password' && item ? 'Leave blank to keep the current password.' : f.hint} htmlFor={id} className={full ? 'full' : ''}>
              {f.type === 'select' ? (
                <select id={id} value={values[f.key]} onChange={(e) => set(f, e.target.value)} required={f.required}>
                  <option value="">{f.placeholder || 'Select...'}</option>
                  {f.options(values, ctx).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={id}
                  type={f.type === 'number' ? 'number' : f.type}
                  value={values[f.key]}
                  onChange={(e) => set(f, f.upper ? e.target.value.toUpperCase() : e.target.value)}
                  required={f.required && !(f.type === 'password' && item)}
                  min={f.min}
                  max={f.max}
                  maxLength={f.maxLength}
                  placeholder={f.placeholder}
                  pattern={f.pattern}
                  title={f.title}
                  autoComplete={f.type === 'password' ? 'new-password' : f.autoComplete || 'off'}
                />
              )}
            </Field>
          );
        })}
        {error && (
          <div className="full">
            <Alert kind="error">{error}</Alert>
          </div>
        )}
      </form>
    </Modal>
  );
}