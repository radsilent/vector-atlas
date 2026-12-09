/** Fetch with retry — resilience for external APIs */
const DEFAULT_OPTS = { maxRetries: 3, baseDelayMs: 500, retryOn: (res) => res?.status >= 500 || res?.status === 429 };

export async function fetchWithRetry(url, init = {}, opts = {}) {
  const { maxRetries, baseDelayMs, retryOn } = { ...DEFAULT_OPTS, ...opts };
  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, init);
      if (res.ok) return res;
      if (attempt < maxRetries && retryOn(res)) {
        await new Promise((r) => setTimeout(r, baseDelayMs * Math.pow(2, attempt)));
        continue;
      }
      throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    } catch (e) {
      lastErr = e;
      if (attempt < maxRetries) await new Promise((r) => setTimeout(r, baseDelayMs * Math.pow(2, attempt)));
      else throw lastErr;
    }
  }
  throw lastErr;
}

export async function fetchJsonWithRetry(url, init = {}, opts = {}) {
  const res = await fetchWithRetry(url, { ...init, headers: { accept: 'application/json', ...init.headers } }, opts);
  const text = await res.text();
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const jsonCt = ct.includes('application/json') || ct.includes('+json');
  const trimmed = text.trim();
  const looksJson = /^[\[{]/.test(trimmed);
  if (!jsonCt && !looksJson) {
    throw new Error(
      `Expected JSON, got ${ct || '(no content-type)'}; first bytes: ${JSON.stringify(trimmed.slice(0, 80))}`,
    );
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(
      `Invalid JSON (${ct || 'no content-type'}): ${e?.message || e}; first bytes: ${JSON.stringify(trimmed.slice(0, 80))}`,
    );
  }
}
