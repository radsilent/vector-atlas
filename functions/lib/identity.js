/**
 * Who is calling. Two proofs are accepted, never a bare header:
 *  1. a Vector Atlas session cookie (email-code sign-in on the public site), HMAC-signed
 *     with SESSION_SECRET;
 *  2. a Cloudflare Access token (private site), verified against the team's signing keys.
 */
const TEAM = 'https://vectorstreamsystems.cloudflareaccess.com';
const COOKIE = 'va_session';
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function makeSession(env, email, days = 30) {
  const body = b64u(enc.encode(JSON.stringify({ e: email, x: Date.now() + days * 86400000 })));
  const sig = b64u(await crypto.subtle.sign('HMAC', await hmacKey(env.SESSION_SECRET), enc.encode(body)));
  return `${COOKIE}=${body}.${sig}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${days * 86400}`;
}
export const clearSession = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

async function fromSession(request, env) {
  if (!env.SESSION_SECRET) return '';
  const m = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]+)\\.([A-Za-z0-9_-]+)`));
  if (!m) return '';
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(env.SESSION_SECRET), fromB64u(m[2]), enc.encode(m[1]));
  if (!ok) return '';
  try {
    const { e, x } = JSON.parse(new TextDecoder().decode(fromB64u(m[1])));
    return x > Date.now() ? String(e).toLowerCase() : '';
  } catch { return ''; }
}

let certs = null; let certsAt = 0;
async function accessKeys() {
  if (!certs || Date.now() - certsAt > 3600_000) {
    const r = await fetch(`${TEAM}/cdn-cgi/access/certs`);
    certs = (await r.json()).keys || [];
    certsAt = Date.now();
  }
  return certs;
}

async function fromAccess(request) {
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token) return '';
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) return '';
  try {
    const header = JSON.parse(new TextDecoder().decode(fromB64u(h)));
    const jwk = (await accessKeys()).find((k) => k.kid === header.kid);
    if (!jwk || header.alg !== 'RS256') return '';
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromB64u(s), enc.encode(`${h}.${p}`)))) return '';
    const claims = JSON.parse(new TextDecoder().decode(fromB64u(p)));
    if (claims.iss !== TEAM || !(claims.exp * 1000 > Date.now())) return '';
    return String(claims.email || '').toLowerCase();
  } catch { return ''; }
}

export async function whoIs(request, env) {
  return (await fromSession(request, env)) || (await fromAccess(request));
}
