/** GET /api/tariffs/layers: country duties and Section 232 programs (see functions/lib/layers.js). */
import { json } from '../../lib/tariff-http.js';
import { getLayers } from '../../lib/layers.js';

export async function onRequestGet() {
  try {
    return json(await getLayers(), { maxAge: 3600 });
  } catch (e) {
    return json({ ok: false, error: `Tariff schedule unavailable: ${e.message}` }, { status: 502 });
  }
}
