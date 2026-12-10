// Prompt enhancement for the Image Studio - uses the same free text models as chat.
import { cors, json, clientIp, getUser, rateLimit, clampText, fetchWithTimeout, httpError } from '../server/helpers.js';
import { hordeHeaders, HORDE_TEXT_URL, POLLINATIONS_TEXT_URL } from '../server/models.js';

export const config = { maxDuration: 45 };

const SYSTEM = `You are a prompt engineer for text-to-image models. Rewrite the user's image prompt into a single vivid, specific prompt of 25-60 words. Add subject detail, composition, lighting, lens, materials and atmosphere. Keep the user's language (Arabic or English). Output ONLY the final prompt - no quotes, no explanation, no markdown.`;

async function hordeEnhance(prompt) {
  const body = {
    prompt: `<|im_start|>system\n${SYSTEM}<|im_end|>\n<|im_start|>user\n${prompt}<|im_end|>\n<|im_start|>assistant\n`,
    models: ['koboldcpp/gemma-4-31B-it-heretic', 'Qwen/Qwen3.8-Flash-Next', 'koboldcpp/Llama-3.2-3B-Instruct'],
    max_length: 220,
    max_context_length: 4096,
    temperature: 0.8,
    nsfw: false,
    trusted_workers: false,
  };
  const sub = await fetchWithTimeout(`${HORDE_TEXT_URL}/generate/text/async`, {
    method: 'POST', headers: hordeHeaders(), body: JSON.stringify(body),
  }, 20000);
  const data = await sub.json().catch(() => ({}));
  if (!sub.ok || !data.id) throw httpError(502, (data && data.message) || 'Prompt enhancer unavailable');
  const deadline = Date.now() + 34000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1200));
    const st = await fetchWithTimeout(`${HORDE_TEXT_URL}/generate/text/status/${data.id}`, { headers: hordeHeaders() }, 12000)
      .then((r) => r.json()).catch(() => null);
    if (!st) continue;
    if (st.faulted) throw httpError(502, 'Prompt enhancer worker failed');
    if (st.done) {
      const text = String(st.generations?.[0]?.text || '').replace(/<\|im_(start|end)\|>/g, '').trim();
      if (!text) throw httpError(502, 'Prompt enhancer returned nothing');
      return { text, provider: 'horde' };
    }
  }
  throw httpError(504, 'Prompt enhancer timed out');
}

async function pollinationsEnhance(prompt) {
  const res = await fetchWithTimeout(POLLINATIONS_TEXT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'openai-fast',
      messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }],
      temperature: 0.8,
    }),
  }, 30000);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw httpError(res.status, data?.error?.message || 'Prompt enhancer unavailable');
  const text = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!text) throw httpError(502, 'Prompt enhancer returned nothing');
  return { text, provider: 'pollinations' };
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  const ip = clientIp(req);
  const user = await getUser(req);
  const limit = rateLimit(`enhance:${user ? user.id : ip}`, 12, 60 * 1000);
  if (!limit.ok) return json(res, 429, { error: `Too many requests. Wait ${limit.retryAfter}s.`, retryAfter: limit.retryAfter });

  const body = req.body && typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
  const prompt = clampText(body.prompt, 1500).trim();
  if (!prompt) return json(res, 400, { error: 'prompt is required' });

  try {
    let out;
    try {
      out = await hordeEnhance(prompt);
    } catch (err) {
      console.warn('horde enhance failed, trying pollinations:', err.message);
      out = await pollinationsEnhance(prompt);
    }
    return json(res, 200, { prompt: out.text.replace(/^["']|["']$/g, '').trim(), provider: out.provider });
  } catch (err) {
    return json(res, err.status || 502, { error: err.message || 'Prompt enhancement failed' });
  }
}
