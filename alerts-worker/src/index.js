/**
 * Vector Atlas tariff alerts.
 *
 * Daily cron: for every watched HTS code, compare today's tariff picture (rate, USMCA rate,
 * Chapter 99 add-ons) with the last one, and look for new Federal Register documents that
 * cite the code. Each person whose codes changed gets one digest email.
 *
 * fetch() is reachable only through the Pages service binding (no public URL):
 *   POST /run      { email, mode: 'preview' | 'send' }   status digest for one person, now
 */
import { snapshotCode, digits, dotted } from '../../functions/lib/hts-core.js';
import { cachedJson } from '../../functions/lib/tariff-http.js';
import { runPipeline } from '../../functions/lib/pipeline.js';

const FR = 'https://www.federalregister.gov/api/v1/documents.json';
const FR_AGENCIES = [
  'trade-representative-office-of-united-states',
  'u-s-customs-and-border-protection',
  'international-trade-administration',
  'international-trade-commission',
  'executive-office-of-the-president',
];

const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

/** What changed between two snapshots of one code, as readable lines. */
export function diff(prev, cur) {
  if (!prev) return [];
  if (!cur) return [`No longer found in the tariff schedule (it may have been renumbered or split).`];
  const out = [];
  if (prev.general !== cur.general) out.push(`General duty changed from ${prev.general || 'none'} to ${cur.general || 'none'}.`);
  if ((prev.usmca || '') !== (cur.usmca || '')) out.push(`USMCA rate changed from ${prev.usmca || 'none'} to ${cur.usmca || 'none'}.`);
  if (prev.column2 !== cur.column2) out.push(`Column 2 rate changed from ${prev.column2 || 'none'} to ${cur.column2 || 'none'}.`);
  const a = prev.addOns || {}; const b = cur.addOns || {};
  for (const ref of Object.keys(b)) {
    if (!a[ref]) out.push(`New add-on duty linked: ${ref} ${b[ref].rate ? `(${b[ref].rate})` : ''} ${b[ref].description}`.trim());
    else if (a[ref].rate !== b[ref].rate) out.push(`Add-on ${ref} changed from ${a[ref].rate || 'none'} to ${b[ref].rate || 'none'}.`);
  }
  for (const ref of Object.keys(a)) if (!b[ref]) out.push(`Add-on duty ${ref} is no longer linked to this line.`);
  return out;
}

/** Federal Register documents citing the code, published since `since`. */
async function documentsFor(code, since) {
  const d = digits(code);
  const forms = [...new Set([dotted(d.slice(0, 8)), d.length > 8 ? dotted(d) : null].filter(Boolean))];
  const qs = new URLSearchParams({ per_page: '20', order: 'newest' });
  qs.set('conditions[term]', forms.map((f) => `"${f}"`).join(' | '));
  qs.set('conditions[publication_date][gte]', since);
  for (const a of FR_AGENCIES) qs.append('conditions[agencies][]', a);
  for (const f of ['document_number', 'title', 'type', 'publication_date', 'effective_on', 'html_url']) qs.append('fields[]', f);
  const r = await cachedJson(`${FR}?${qs}`, 1800);
  return (r.results || []).map((x) => ({ id: x.document_number, title: x.title, type: x.type, published: x.publication_date, effective: x.effective_on, url: x.html_url }));
}

/** Check one code: changes since the last run, and new documents. Writes state unless dryRun. */
async function checkCode(env, code, { dryRun = false } = {}) {
  const prevRow = await env.DB.prepare('SELECT data, checked_at FROM snapshots WHERE hts = ?').bind(code).first();
  const prev = prevRow ? JSON.parse(prevRow.data) : null;
  let cur = null; let error = null;
  try { cur = await snapshotCode(code); } catch (e) { error = String(e.message || e); }
  const since = prevRow ? prevRow.checked_at.slice(0, 10) : daysAgo(30);
  let docs = [];
  try { docs = await documentsFor(code, since); } catch { /* the rate check still counts */ }
  const seen = new Set((await env.DB.prepare('SELECT doc FROM seen_docs WHERE hts = ?').bind(code).all()).results.map((r) => r.doc));
  const newDocs = prevRow ? docs.filter((d) => !seen.has(d.id)) : [];   // first run sets a baseline
  const changes = error ? [] : diff(prev, cur);
  if (!dryRun) {
    if (cur || !prev) {
      await env.DB.prepare('INSERT INTO snapshots (hts, data, checked_at) VALUES (?, ?, ?) ON CONFLICT(hts) DO UPDATE SET data = excluded.data, checked_at = excluded.checked_at')
        .bind(code, JSON.stringify(cur), new Date().toISOString()).run();
    }
    for (const d of docs) await env.DB.prepare('INSERT OR IGNORE INTO seen_docs (hts, doc) VALUES (?, ?)').bind(code, d.id).run();
  }
  return { code, current: cur, changes, newDocs, error };
}

function render(results, { siteUrl, status = false }) {
  const changed = results.filter((r) => r.changes.length || r.newDocs.length);
  const subject = status
    ? `Vector Atlas: status of your ${results.length} watched tariff code${results.length === 1 ? '' : 's'}`
    : `Vector Atlas: ${changed.length} watched tariff code${changed.length === 1 ? '' : 's'} changed`;
  const text = [];
  const html = [`<div style="font:14px/1.5 -apple-system,Segoe UI,sans-serif;color:#111;max-width:640px">`,
    `<h2 style="font-size:18px;margin:0 0 4px">${subject.replace('Vector Atlas: ', '')}</h2>`,
    `<p style="color:#555;margin:0 0 16px">${status ? 'Current tariff picture for every code you watch.' : 'Changes found in the daily check of the US tariff schedule and the Federal Register.'}</p>`];
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  for (const r of status ? results : changed) {
    const c = r.current;
    const head = `${r.code}${c ? `: ${c.description}` : ''}`;
    const rate = c ? `General ${c.general}${c.usmca ? `, USMCA ${c.usmca}` : ''}${Object.keys(c.addOns).length ? `, add-ons ${Object.entries(c.addOns).map(([k, v]) => `${k} ${v.rate || ''}`.trim()).join('; ')}` : ''}` : (r.error ? `Could not check today: ${r.error}` : 'Not found in the schedule');
    text.push(head, `  Now: ${rate}`);
    html.push(`<div style="border-top:1px solid #ddd;padding:12px 0"><div style="font-weight:600">${esc(head)}</div><div style="color:#555;font-size:13px">Now: ${esc(rate)}</div>`);
    for (const ch of r.changes) { text.push(`  Changed: ${ch}`); html.push(`<div style="color:#b42318;font-size:13px">Changed: ${esc(ch)}</div>`); }
    for (const d of r.newDocs) {
      const line = `${d.published} ${d.type}: ${d.title}${d.effective ? ` (effective ${d.effective})` : ''}`;
      text.push(`  New document: ${line}`, `    ${d.url}`);
      html.push(`<div style="font-size:13px">New document: <a href="${esc(d.url)}">${esc(line)}</a></div>`);
    }
    if (status && !r.changes.length && !r.newDocs.length) { text.push('  No changes since the last check.'); html.push(`<div style="color:#555;font-size:13px">No changes since the last check.</div>`); }
    text.push('');
    html.push('</div>');
  }
  text.push(`Manage your watched codes: ${siteUrl}/#lookup`, 'You get this email because you watch these codes in Vector Atlas. Turn alerts off on the Tariff lookup page.');
  html.push(`<p style="color:#555;font-size:12px;border-top:1px solid #ddd;padding-top:12px">Manage your watched codes at <a href="${siteUrl}/#lookup">Vector Atlas</a>. You get this email because you watch these codes; turn alerts off on the Tariff lookup page. Rates come from the USITC tariff schedule; confirm with your customs broker before quoting.</p></div>`);
  return { subject, text: text.join('\n'), html: html.join('\n') };
}

async function send(env, to, mail, changes) {
  try {
    await env.EMAIL.send({ to, from: { email: env.FROM_EMAIL, name: 'Vector Atlas' }, subject: mail.subject, text: mail.text, html: mail.html });
    await env.DB.prepare('INSERT INTO sent_log (email, subject, changes) VALUES (?, ?, ?)').bind(to, mail.subject, changes).run();
    await env.DB.prepare('INSERT INTO settings (email, last_sent_at) VALUES (?, datetime(\'now\')) ON CONFLICT(email) DO UPDATE SET last_sent_at = excluded.last_sent_at').bind(to).run();
    return { sent: true };
  } catch (e) {
    await env.DB.prepare('INSERT INTO sent_log (email, subject, changes, error) VALUES (?, ?, ?, ?)').bind(to, mail.subject, changes, String(e).slice(0, 300)).run();
    return { sent: false, error: String(e.message || e) };
  }
}

/** The daily job. */
export async function daily(env) {
  const { results: watches } = await env.DB.prepare(
    'SELECT w.email, w.hts FROM watches w LEFT JOIN settings s ON s.email = w.email WHERE COALESCE(s.email_alerts, 1) = 1',
  ).all();
  const codes = [...new Set(watches.map((w) => w.hts))].slice(0, 300);
  const byCode = new Map();
  for (const code of codes) byCode.set(code, await checkCode(env, code));
  const people = [...new Set(watches.map((w) => w.email))];
  const report = [];
  for (const email of people) {
    const mine = watches.filter((w) => w.email === email).map((w) => byCode.get(w.hts)).filter(Boolean);
    const n = mine.filter((r) => r.changes.length || r.newDocs.length).length;
    if (!n) { report.push({ email, changed: 0 }); continue; }
    report.push({ email, changed: n, ...(await send(env, email, render(mine, { siteUrl: env.SITE_URL }), n)) });
  }
  return { checked: codes.length, report, at: today() };
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil((async () => {
      // Scheduled pipelines first, so the digest sees today's data.
      const { results } = await env.DB.prepare("SELECT id, owner FROM pipelines WHERE schedule = 'daily' LIMIT 100").all();
      for (const p of results) await runPipeline(env, p.owner, p.id);
      await daily(env);
    })());
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/send-code') {
      const { email, code } = await request.json().catch(() => ({}));
      if (!email || !/^\d{6}$/.test(String(code))) return Response.json({ ok: false }, { status: 400 });
      try {
        await env.EMAIL.send({
          to: email, from: { email: env.FROM_EMAIL, name: 'Vector Atlas' },
          subject: `Your Vector Atlas sign-in code: ${code}`,
          text: `Your sign-in code is ${code}. It works for 10 minutes.\n\nIf you did not ask for this, ignore this email.`,
          html: `<div style="font:15px/1.5 -apple-system,Segoe UI,sans-serif"><p>Your Vector Atlas sign-in code:</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p><p style="color:#555">It works for 10 minutes. If you did not ask for this, ignore this email.</p></div>`,
        });
        return Response.json({ ok: true });
      } catch (e) {
        return Response.json({ ok: false, error: String(e.message || e) }, { status: 502 });
      }
    }
    if (request.method !== 'POST' || url.pathname !== '/run') return new Response('Not found', { status: 404 });
    const { email, mode } = await request.json().catch(() => ({}));
    if (!email) return Response.json({ ok: false, error: 'email required' }, { status: 400 });
    const { results } = await env.DB.prepare('SELECT hts FROM watches WHERE email = ? ORDER BY hts').bind(email).all();
    if (!results.length) return Response.json({ ok: false, error: 'You are not watching any codes yet.' }, { status: 400 });
    const checked = [];
    for (const r of results.slice(0, 50)) checked.push(await checkCode(env, r.hts, { dryRun: true }));
    const mail = render(checked, { siteUrl: env.SITE_URL, status: true });
    if (mode !== 'send') return Response.json({ ok: true, preview: mail });
    return Response.json({ ok: true, ...(await send(env, email, mail, 0)) });
  },
};
