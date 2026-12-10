// Live status of every free provider ZERAK GPT depends on.
// These probes only read metadata endpoints, so they never consume generation quota.
import { cors, json, fetchWithTimeout } from '../server/helpers.js';
import { KONTEXT_SPACE, FINEGRAIN_SPACE, HORDE_TEXT_URL, TEXT_MODELS } from '../server/models.js';

export const config = { maxDuration: 30 };

async function probe(name, url, extract) {
  const started = Date.now();
  try {
    const res = await fetchWithTimeout(url, { headers: { 'User-Agent': 'zerak-gpt/1.0 (+status)' } }, 12000);
    if (!res.ok) return { name, ok: false, detail: `HTTP ${res.status}`, ms: Date.now() - started };
    const data = await res.json().catch(() => null);
    return { name, ok: true, detail: extract ? extract(data) : 'reachable', ms: Date.now() - started };
  } catch (err) {
    return { name, ok: false, detail: err.name === 'AbortError' ? 'timed out' : err.message, ms: Date.now() - started };
  }
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });

  const [pollText, pollImage, horde, kontext, finegrain] = await Promise.all([
    probe('Pollinations text (GPT-6 Luna)', 'https://text.pollinations.ai/models',
      (d) => `${(d || []).length} keyless model(s)`),
    probe('Pollinations image (NVIDIA Sana)', 'https://image.pollinations.ai/models',
      (d) => `${(d || []).join(', ')}`),
    probe('AI Horde community GPUs', `${HORDE_TEXT_URL}/status/models?type=text&min_count=1`,
      (d) => `${(d || []).length} text models online`),
    probe('FLUX.1-Kontext editing Space', `${KONTEXT_SPACE}/gradio_api/info`,
      () => 'online'),
    probe('Finegrain upscaler Space', `${FINEGRAIN_SPACE}/gradio_api/info`,
      () => 'online'),
  ]);

  return json(res, 200, {
    checkedAt: new Date().toISOString(),
    free: true,
    providers: [
      { ...pollText, limit: '1 reply per 45 s per IP (keyless tier)' },
      { ...pollImage, limit: '1 image per 45 s per IP (keyless tier)' },
      { ...horde, limit: 'Anonymous priority: text is fast, image jobs queue for minutes' },
      { ...kontext, limit: 'Shared community GPU, anonymous quota may run out' },
      { ...finegrain, limit: 'Shared community GPU, anonymous quota may run out' },
    ],
    models: TEXT_MODELS.map((m) => ({ id: m.id, label: m.label, provider: m.provider, note: m.note })),
  });
}
