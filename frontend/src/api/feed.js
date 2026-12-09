import { fetchWithRetry } from './fetchWithRetry.js';
export async function fetchHeadlines(options = {}) {
  const { category = 'all', limit = 500, timeRange = 'all' } = options;
  const params = new URLSearchParams({ category, limit: String(limit) });
  if (timeRange !== 'all') params.set('timeRange', timeRange);
  const res = await fetchWithRetry(`/api/feed/aggregate?${params}`, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`Feed API ${res.status}`);
  return res.json();
}
