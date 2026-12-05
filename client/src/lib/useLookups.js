import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

/** Loads the admin master data (offices, departments, services, counters) used to fill form dropdowns. */
export function useLookups() {
  const [state, setState] = useState({ offices: [], departments: [], services: [], counters: [], loading: true, error: null });

  const reload = useCallback(async () => {
    try {
      const [offices, departments, services, counters] = await Promise.all([
        api.get('/admin/offices'),
        api.get('/admin/departments'),
        api.get('/admin/services'),
        api.get('/admin/counters'),
      ]);
      setState({ offices, departments, services, counters, loading: false, error: null });
    } catch (error) {
      setState((s) => ({ ...s, loading: false, error }));
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return { ...state, reload };
}

export const idOf = (v) => (v && typeof v === 'object' ? v._id : v);
