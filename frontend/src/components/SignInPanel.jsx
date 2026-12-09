/** Email-code sign-in, shown when saving watched codes needs an account. */
import React, { useState } from 'react';
import { colors } from '../theme.js';
import { startSignIn, verifySignIn, syncWatchlist } from '../tariffs/api.js';
import { card, input, button, Notice } from '../tariffs/ui.jsx';

export default function SignInPanel({ onDone }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState('email');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const go = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg('');
    try {
      if (step === 'email') { await startSignIn(email); setStep('code'); }
      else { await verifySignIn(email, code); await syncWatchlist(); onDone?.(); }
    } catch (err) { setMsg(err.message); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={go} style={{ ...card, maxWidth: 900, marginBottom: 16, padding: 14 }}>
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>Sign in to watch codes and get email alerts</div>
      <div style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 10 }}>
        {step === 'email' ? 'We email you a 6-digit code. No password.' : `Enter the code sent to ${email}.`}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {step === 'email'
          ? <input style={{ ...input, maxWidth: 320 }} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
          : <input style={{ ...input, maxWidth: 160, letterSpacing: 3 }} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" />}
        <button type="submit" style={button(true)} disabled={busy}>{busy ? 'Working…' : step === 'email' ? 'Email me a code' : 'Sign in'}</button>
        {step === 'code' && <button type="button" style={button(false)} onClick={() => { setStep('email'); setCode(''); }}>Use another email</button>}
      </div>
      {msg && <div style={{ marginTop: 10 }}><Notice tone="bad">{msg}</Notice></div>}
    </form>
  );
}
