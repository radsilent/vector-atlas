/**
 * Email-code sign-in for the public site.
 *   POST /api/auth/start   { email }        -> emails a 6-digit code (10 minutes)
 *   POST /api/auth/verify  { email, code }  -> sets the session cookie
 *   GET  /api/auth/me                       -> { email } or 401
 *   POST /api/auth/logout
 */
import { json } from '../../lib/tariff-http.js';
import { whoIs, makeSession, clearSession } from '../../lib/identity.js';

const EMAIL = /^[^\s@<>()",;:]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function allow(env, key, max) {
  const hour = Math.floor(Date.now() / 3600_000);
  await env.DB.prepare('INSERT INTO send_limits (key, hour, n) VALUES (?, ?, 1) ON CONFLICT(key, hour) DO UPDATE SET n = n + 1').bind(key, hour).run();
  const row = await env.DB.prepare('SELECT n FROM send_limits WHERE key = ? AND hour = ?').bind(key, hour).first();
  return row.n <= max;
}

export async function onRequest({ request, env, params }) {
  const action = (params.path || [])[0];
  if (action === 'me') {
    const email = await whoIs(request, env);
    return email ? json({ ok: true, email }) : json({ ok: false, error: 'Not signed in' }, { status: 401 });
  }
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, { status: 405 });
  if (action === 'logout') return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json', 'set-cookie': clearSession() } });
  if (!env.DB || !env.ALERTS || !env.SESSION_SECRET) return json({ ok: false, error: 'Sign-in is not configured.' }, { status: 500 });

  const body = await request.json().catch(() => ({}));
  const email = String(body.email || '').trim().toLowerCase();
  if (!EMAIL.test(email)) return json({ ok: false, error: 'Enter a valid email address.' }, { status: 400 });

  if (action === 'start') {
    const ip = request.headers.get('cf-connecting-ip') || 'unknown';
    if (!(await allow(env, `email:${email}`, 4)) || !(await allow(env, `ip:${ip}`, 10))) {
      return json({ ok: false, error: 'Too many codes requested. Try again in an hour.' }, { status: 429 });
    }
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
    await env.DB.prepare('INSERT INTO login_codes (email, code_hash, expires_at, tries) VALUES (?, ?, ?, 0) ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, tries = 0')
      .bind(email, await sha(`${email}:${code}`), Date.now() + 10 * 60_000).run();
    const res = await env.ALERTS.fetch('https://alerts/send-code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, code }) });
    const out = await res.json().catch(() => ({ ok: false }));
    return out.ok ? json({ ok: true }) : json({ ok: false, error: 'Could not send the code. Try again shortly.' }, { status: 502 });
  }

  if (action === 'verify') {
    const row = await env.DB.prepare('SELECT code_hash, expires_at, tries FROM login_codes WHERE email = ?').bind(email).first();
    if (!row || row.expires_at < Date.now() || row.tries >= 5) return json({ ok: false, error: 'That code has expired. Request a new one.' }, { status: 400 });
    if (row.code_hash !== await sha(`${email}:${String(body.code || '').trim()}`)) {
      await env.DB.prepare('UPDATE login_codes SET tries = tries + 1 WHERE email = ?').bind(email).run();
      return json({ ok: false, error: 'That code is not right.' }, { status: 400 });
    }
    await env.DB.prepare('DELETE FROM login_codes WHERE email = ?').bind(email).run();
    return new Response(JSON.stringify({ ok: true, email }), { headers: { 'content-type': 'application/json', 'set-cookie': await makeSession(env, email) } });
  }
  return json({ ok: false, error: 'Not found' }, { status: 404 });
}
