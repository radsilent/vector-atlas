import { fetchWithRetry } from './fetchWithRetry.js';
export async function fetchEvents(options = {}) {
  const { period = 'day' } = options;
  const url = `/api/events/all?period=${period}`;
  const res = await fetchWithRetry(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`Events API ${res.status}`);
  return res.json();
}
