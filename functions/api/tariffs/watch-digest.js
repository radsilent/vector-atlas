/**
 * POST { mode: 'preview' | 'send' } -> a status digest of the signed-in person's watched
 * codes, built by the alerts worker. 'preview' only returns it; 'send' emails it to them.
 */
import { json } from '../../lib/tariff-http.js';
import { whoIs } from '../../lib/identity.js';

export async function onRequestPost({ request, env }) {
  const email = await whoIs(request, env);
  if (!email) return json({ ok: false, signin: true, error: 'Sign in first.' }, { status: 401 });
  if (!env.ALERTS) return json({ ok: false, error: 'The alerts service is not connected.' }, { status: 500 });
  const { mode } = await request.json().catch(() => ({}));
  const res = await env.ALERTS.fetch('https://alerts/run', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, mode: mode === 'send' ? 'send' : 'preview' }),
  });
  return json(await res.json(), { status: res.status });
}
