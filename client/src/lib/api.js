const BASE = import.meta.env.VITE_API_URL || '';
const TOKEN_KEY = 'dqms_auth_token';

// Per-tab storage: each tab keeps its own login, so an admin tab and several staff tabs can be open side by side.

export const getAuthToken = () => {
  try {
    return sessionStorage.getItem(TOKEN_KEY);   // was localStorage
  } catch {
    return null;
  }
};
export const setAuthToken = (t) => {
  try {
    if (t) sessionStorage.setItem(TOKEN_KEY, t);   // was localStorage
    else sessionStorage.removeItem(TOKEN_KEY);     // was localStorage
    localStorage.removeItem(TOKEN_KEY); // drop the old shared copy from earlier versions
  } catch {
    /* storage unavailable */
  }
};

async function request(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const send = () =>
    fetch(`${BASE}/api${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  let res;
  const startedAt = Date.now();
  try {
    res = await send();
  } catch {
    // The first request after an idle period can hit a connection the server already closed. That
    // fails almost instantly and the request never reached the server, so repeating it once is safe.
    // A failure that took longer (a real outage or timeout) is not repeated for writes.
    const failedFast = Date.now() - startedAt < 1500;
    if (method !== 'GET' && !failedFast) throw new Error('Could not reach the server. Please try again.');
    await new Promise((resolve) => setTimeout(resolve, 150));
    try {
      res = await send();
    } catch {
      throw new Error('Cannot reach the server. Please check your internet connection and try again.');
    }
  }

  if (!res.ok) {
    if (res.status === 401 && token && !path.startsWith('/auth/login')) {
      window.dispatchEvent(new Event('dqms:unauthorized'));
    }
    const err = new Error(data?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.details = data?.details;
    throw err;
  }
  return data;
}

export const api = {
  get: (path) => request(path),
  post: (path, body = {}) => request(path, { method: 'POST', body }),
  put: (path, body = {}) => request(path, { method: 'PUT', body }),
  patch: (path, body = {}) => request(path, { method: 'PATCH', body }),
  del: (path) => request(path, { method: 'DELETE' }),
};