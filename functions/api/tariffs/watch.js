/**
 * The signed-in person's watched HTS codes and email alert setting, stored in D1.
 * Identity: an email-code session (public site) or a verified Cloudflare Access token (private site).
 *   GET                      -> { email, alerts, codes, lastSent }
 *   POST   { hts }           -> watch a code
 *   DELETE ?hts=...          -> stop watching
 *   PUT    { alerts: bool }  -> turn email alerts on or off
 */
import { json } from '../../lib/tariff-http.js';
import { whoIs } from '../../lib/identity.js';

const CODE = /^\d{4}(\.\d{2}){1,3}$/;

async function state(env, email) {
  const { results } = await env.DB.prepare('SELECT hts FROM watches WHERE email = ? ORDER BY created_at').bind(email).all();
  const s = await env.DB.prepare('SELECT email_alerts, last_sent_at FROM settings WHERE email = ?').bind(email).first();
  return { ok: true, email, alerts: s ? Boolean(s.email_alerts) : true, lastSent: s?.last_sent_at || null, codes: results.map((r) => r.hts) };
}

export async function onRequest({ request, env }) {
  const email = await whoIs(request, env);
  if (!email) return json({ ok: false, signin: true, error: 'Sign in to save watched codes and get email alerts.' }, { status: 401 });
  if (!env.DB) return json({ ok: false, error: 'Watchlist storage is not configured.' }, { status: 500 });
  const url = new URL(request.url);

  if (request.method === 'POST') {
    const { hts } = await request.json().catch(() => ({}));
    if (!CODE.test(String(hts || ''))) return json({ ok: false, error: 'Use a dotted HTS code such as 4011.20.10.' }, { status: 400 });
    const count = await env.DB.prepare('SELECT COUNT(*) n FROM watches WHERE email = ?').bind(email).first();
    if (count.n >= 100) return json({ ok: false, error: 'You can watch up to 100 codes.' }, { status: 400 });
    await env.DB.prepare('INSERT OR IGNORE INTO watches (email, hts) VALUES (?, ?)').bind(email, hts).run();
  } else if (request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM watches WHERE email = ? AND hts = ?').bind(email, url.searchParams.get('hts') || '').run();
  } else if (request.method === 'PUT') {
    const { alerts } = await request.json().catch(() => ({}));
    await env.DB.prepare('INSERT INTO settings (email, email_alerts) VALUES (?, ?) ON CONFLICT(email) DO UPDATE SET email_alerts = excluded.email_alerts')
      .bind(email, alerts ? 1 : 0).run();
  } else if (request.method !== 'GET') {
    return json({ ok: false, error: 'Method not allowed' }, { status: 405 });
  }
  return json(await state(env, email));
}
