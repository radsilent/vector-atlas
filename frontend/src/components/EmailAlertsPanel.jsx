/** Email alert controls for watched HTS codes (Tariff lookup page). */
import React, { useState } from 'react';
import { colors } from '../theme.js';
import { setEmailAlerts, watchDigest } from '../tariffs/api.js';
import { card, button, Notice } from '../tariffs/ui.jsx';

export default function EmailAlertsPanel({ watch }) {
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const [preview, setPreview] = useState(null);

  if (!watch.codes.length) return null;
  const run = async (what, fn) => {
    setBusy(what); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ tone: 'bad', text: e.message }); } finally { setBusy(''); }
  };

  return (
    <div style={{ ...card, maxWidth: 900, marginBottom: 16, padding: 14 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, fontWeight: 600 }}>
          <input type="checkbox" checked={watch.alerts} disabled={busy === 'toggle'}
            onChange={(e) => run('toggle', () => setEmailAlerts(e.target.checked))} />
          Email alerts
        </label>
        <span style={{ fontSize: 12, color: colors.textSecondary, flex: 1, minWidth: 240 }}>
          {watch.alerts
            ? <>Each morning, an email to <b style={{ color: colors.textPrimary }}>{watch.email}</b> if a watched code's duty, USMCA rate or add-on tariffs change, or a new Federal Register document cites it.</>
            : 'Off. Your watched codes are saved, but no emails are sent.'}
          {watch.lastSent && <> Last sent {watch.lastSent} UTC.</>}
        </span>
        <button type="button" style={button(false)} disabled={Boolean(busy)}
          onClick={() => run('preview', async () => setPreview((await watchDigest('preview')).preview))}>
          {busy === 'preview' ? 'Checking codes…' : 'Preview digest'}
        </button>
        <button type="button" style={button(false)} disabled={Boolean(busy)}
          onClick={() => run('send', async () => {
            const r = await watchDigest('send');
            setMsg(r.sent ? { tone: 'info', text: `Sent to ${watch.email}.` } : { tone: 'bad', text: `Not sent: ${r.error}` });
          })}>
          {busy === 'send' ? 'Sending…' : 'Email me a test'}
        </button>
      </div>
      {msg && <div style={{ marginTop: 10 }}><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      {preview && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 6 }}>Subject: <b style={{ color: colors.textPrimary }}>{preview.subject}</b></div>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, background: colors.surfaceElevated, padding: 12, borderRadius: 6, margin: 0, maxHeight: 320, overflow: 'auto', color: colors.textPrimary }}>{preview.text}</pre>
          <button type="button" style={{ ...button(false), marginTop: 8 }} onClick={() => setPreview(null)}>Close preview</button>
        </div>
      )}
    </div>
  );
}
