/** Client for the /api/tariffs endpoints, plus a local watchlist. */
async function get(path) {
  const res = await fetch(path, { headers: { accept: 'application/json' } });
  let data;
  try { data = await res.json(); } catch { throw new Error(`Server answered HTTP ${res.status}`); }
  if (!res.ok || data.ok === false) throw new Error(data.error || `Server answered HTTP ${res.status}`);
  return data;
}

export const searchHts = (q) => get(`/api/tariffs/hts?q=${encodeURIComponent(q)}`);
export const tariffActions = ({ q = '', days = 90, kind = 'tariffs' } = {}) =>
  get(`/api/tariffs/actions?days=${days}&kind=${kind}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
export const borderWaits = () => get('/api/tariffs/border');

/** Pick the line that carries the duty rate for a code: the longest prefix with a rate. */
export function rateLineFor(code, results) {
  const want = code.replace(/[^0-9]/g, '');
  const withRate = results.filter((r) => r.general && want.startsWith(r.hts.replace(/[^0-9]/g, '')));
  withRate.sort((a, b) => b.hts.length - a.hts.length);
  return withRate[0] || null;
}

const KEY = 'vectoratlas.tariffs.watchlist';
const empty = { codes: [], keywords: [], email: '', alerts: true, lastSent: null, synced: false };
export function loadWatchlist() {
  try { return { ...empty, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return { ...empty }; }
}
export function saveWatchlist(w) {
  localStorage.setItem(KEY, JSON.stringify(w));
  window.dispatchEvent(new Event('vectoratlas-watchlist'));
}

// Watched codes live on the server (so the daily email can use them); keywords stay local.
async function send(method, body, query = '') {
  const res = await fetch(`/api/tariffs/watch${query}`, {
    method, headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({ ok: false, error: `Server answered HTTP ${res.status}` }));
  if (!data.ok) throw Object.assign(new Error(data.error || 'Could not update your watchlist.'), { signin: Boolean(data.signin) });
  const w = loadWatchlist();
  saveWatchlist({ ...w, codes: data.codes, email: data.email, alerts: data.alerts, lastSent: data.lastSent, synced: true });
  return data;
}
export const syncWatchlist = () => send('GET');
export const setEmailAlerts = (on) => send('PUT', { alerts: on });
export async function toggleWatch(kind, value) {
  const w = loadWatchlist();
  if (kind === 'codes') {
    return w.codes.includes(value) ? send('DELETE', null, `?hts=${encodeURIComponent(value)}`) : send('POST', { hts: value });
  }
  const list = new Set(w[kind]);
  list.has(value) ? list.delete(value) : list.add(value);
  saveWatchlist({ ...w, [kind]: [...list] });
  return null;
}
export async function watchDigest(mode = 'preview') {
  const res = await fetch('/api/tariffs/watch-digest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode }) });
  const data = await res.json().catch(() => ({ ok: false, error: `Server answered HTTP ${res.status}` }));
  if (!data.ok) throw new Error(data.error || 'Could not build the digest.');
  return data;
}

export const money = (x) =>
  x == null ? '' : x.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });

let layersPromise = null;
export function tariffLayers() {
  layersPromise ||= get('/api/tariffs/layers').catch((e) => { layersPromise = null; throw e; });
  return layersPromise;
}

async function auth(path, body) {
  const res = await fetch(`/api/auth/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
  const data = await res.json().catch(() => ({ ok: false, error: `Server answered HTTP ${res.status}` }));
  if (!data.ok) throw new Error(data.error || 'Sign-in failed.');
  return data;
}
export const startSignIn = (email) => auth('start', { email });
export const verifySignIn = (email, code) => auth('verify', { email, code });
export const signOut = () => auth('logout');

async function call(method, path, body) {
  const res = await fetch(path, { method, headers: { 'content-type': 'application/json', accept: 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({ ok: false, error: `Server answered HTTP ${res.status}` }));
  if (!data.ok) throw Object.assign(new Error(data.error || `Server answered HTTP ${res.status}`), { signin: Boolean(data.signin) });
  return data;
}
export const pipelinesApi = {
  list: () => call('GET', '/api/pipelines'),
  get: (id) => call('GET', `/api/pipelines/${id}`),
  create: (body) => call('POST', '/api/pipelines', body),
  update: (id, body) => call('PUT', `/api/pipelines/${id}`, body),
  run: (id) => call('POST', `/api/pipelines/${id}/run`),
  remove: (id) => call('DELETE', `/api/pipelines/${id}`),
  draft: (body) => call('POST', '/api/pipelines/draft', body),
  input: (id, version) => call('GET', `/api/pipelines/${id}/input${version ? `?version=${version}` : ''}`),
  output: (id) => call('GET', `/api/pipelines/${id}/output`),
};
export const graphApi = {
  all: () => call('GET', '/api/graph'),
  node: (id) => call('GET', `/api/graph/node?id=${encodeURIComponent(id)}`),
  impact: (id, delta) => call('GET', `/api/graph/impact?node=${encodeURIComponent(id)}&delta=${delta}`),
};

/** US freight locations (BTS NTAD): seaports, rail ramps, air cargo, Ro/Ro, truck parking. Cached per page load. */
let freightPromise = null;
export function freightLocations() {
  if (!freightPromise) freightPromise = fetch('/api/freight/locations').then((r) => r.json()).then((d) => { if (!d.ok) throw new Error(d.error || 'Freight locations unavailable'); return d; }).catch((e) => { freightPromise = null; throw e; });
  return freightPromise;
}
export const HUB_TYPES = {
  port: { label: 'Seaports', one: 'Seaport', color: '#38bdf8' },
  rail: { label: 'Rail intermodal ramps', one: 'Rail intermodal ramp', color: '#f97316' },
  air: { label: 'Air cargo terminals', one: 'Air cargo terminal', color: '#e879f9' },
  roro: { label: 'Ro/Ro terminals', one: 'Ro/Ro terminal', color: '#2dd4bf' },
  parking: { label: 'Truck parking', one: 'Truck parking', color: '#94a3b8' },
};
