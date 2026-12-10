// Text-to-image generation - three free, keyless engines. No paid API is ever used.
//  - "flux"        FLUX.1 schnell on a public Hugging Face Space (open weights, Apache-2.0)
//  - "pollinations" NVIDIA Sana via the keyless Pollinations API (1 image / 45 s per IP)
//  - "horde"       AI Horde community GPUs, SD / SDXL open weights (free, but queued)
import {
  cors, json, getUser, clientIp, rateLimit, claimRequest, clampText, fetchWithTimeout,
  storeImage, saveImageRow, httpError, randomId, detectImageMime,
} from '../server/helpers.js';
import {
  IMAGE_STYLES, POLLINATIONS_IMAGE_URL, HORDE_IMAGE_URL, hordeHeaders, HORDE_IMAGE_MODELS,
  FLUX_SCHNELL_SPACE,
} from '../server/models.js';
import { gradioCall, firstUrl } from '../server/gradio.js';
import supabase from './db-client.js';

export const config = { maxDuration: 60 };

function clampSize(v, fallback, step = 8, max = 1536) {
  const n = Number(v) || fallback;
  return Math.min(max, Math.max(256, Math.round(n / step) * step));
}

async function pollinationsImage(fullPrompt, width, height, seed) {
  const url = `${POLLINATIONS_IMAGE_URL}/${encodeURIComponent(fullPrompt)}?width=${width}&height=${height}&seed=${seed}&nologo=true&model=sana`;
  let upstream = await fetchWithTimeout(url, { headers: { Accept: 'image/*' } }, 40000);
  if (upstream.status >= 500) {
    // "Classic API is at its limit" - one short retry, then report honestly.
    await new Promise((r) => setTimeout(r, 2500));
    upstream = await fetchWithTimeout(url, { headers: { Accept: 'image/*' } }, 40000);
  }
  if (upstream.status === 402 || upstream.status === 429) {
    const data = await upstream.json().catch(() => ({}));
    throw httpError(429, (data && data.error && data.error.message) || 'Free image quota reached for this network.', {
      code: 'FREE_LIMIT', retryAfter: Number(upstream.headers.get('retry-after')) || 45, fallback: 'browser',
    });
  }
  if (upstream.status >= 500) {
    const data = await upstream.json().catch(() => ({}));
    throw httpError(503, (data && data.error && data.error.message) || 'The keyless image service is at capacity right now.', {
      code: 'CAPACITY', retryAfter: 10, fallback: 'browser',
    });
  }
  if (!upstream.ok) throw httpError(502, `Image provider returned ${upstream.status}`);
  const buffer = Buffer.from(await upstream.arrayBuffer());
  if (buffer.length < 1000) throw httpError(502, 'Image provider returned an empty image');
  const mime = upstream.headers.get('content-type') || 'image/jpeg';
  return { buffer, mime: mime.startsWith('image/') ? mime.split(';')[0] : 'image/jpeg' };
}

async function fluxImage(fullPrompt, width, height, seed) {
  const result = await gradioCall(
    FLUX_SCHNELL_SPACE,
    '/infer',
    [fullPrompt, seed, false, clampSize(width, 1024, 32, 1536), clampSize(height, 1024, 32, 1536), 4],
    46000
  );
  const url = firstUrl(result);
  if (!url) throw httpError(502, 'The free FLUX service returned no image');
  const res = await fetchWithTimeout(url, {}, 30000);
  if (!res.ok) throw httpError(502, 'Could not download the generated image');
  const buffer = Buffer.from(await res.arrayBuffer());
  return { buffer, mime: detectImageMime(buffer) || 'image/webp' };
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  const user = await getUser(req);
  const ip = clientIp(req);

  // ---------- polling an AI Horde job ----------
  if (req.method === 'GET') {
    const { job, secret } = req.query || {};
    if (!job || !secret) return json(res, 400, { error: 'job and secret are required' });
    const { data: row } = await supabase.from('jobs').select('*').eq('external_id', String(job)).eq('secret', String(secret)).maybeSingle();
    if (!row) return json(res, 404, { error: 'Unknown job' });
    try {
      const check = await fetchWithTimeout(`${HORDE_IMAGE_URL}/generate/check/${job}`, { headers: hordeHeaders() }, 15000).then((r) => r.json());
      if (check.faulted) {
        await supabase.from('jobs').update({ status: 'error', error: 'worker failed' }).eq('id', row.id);
        return json(res, 200, { status: 'error', error: 'The community GPU worker failed this request. Please retry.' });
      }
      if (!check.done) {
        return json(res, 200, {
          status: 'pending', queue: check.queue_position, eta: check.wait_time,
          processing: check.processing, waiting: check.waiting,
        });
      }
      const status = await fetchWithTimeout(`${HORDE_IMAGE_URL}/generate/status/${job}`, { headers: hordeHeaders() }, 25000).then((r) => r.json());
      const gen = status.generations && status.generations[0];
      if (!gen || !gen.img) return json(res, 200, { status: 'error', error: 'The worker returned no image.' });
      const buffer = Buffer.from(gen.img, 'base64');
      const { path, url } = await storeImage(buffer, 'image/webp', row.user_id);
      const payload = row.payload || {};
      const image = await saveImageRow(row.user_id, {
        prompt: payload.prompt, negative_prompt: payload.negativePrompt, style: payload.style,
        mode: 'generate', provider: 'horde', model: gen.model, width: payload.width, height: payload.height,
        seed: payload.seed, url, storage_path: path, meta: { worker: gen.worker_name },
      });
      await supabase.from('jobs').update({ status: 'done', result_url: url }).eq('id', row.id);
      return json(res, 200, { status: 'done', url, image });
    } catch (err) {
      return json(res, 502, { status: 'error', error: err.message });
    }
  }

  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  const limit = rateLimit(`img-gen:${user ? user.id : ip}`, 20, 60 * 1000);
  if (!limit.ok) return json(res, 429, { error: `Too many requests. Wait ${limit.retryAfter}s.`, retryAfter: limit.retryAfter });

  try {
    const body = req.body && typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const prompt = clampText(body.prompt, 1500).trim();
    if (!prompt) return json(res, 400, { error: 'A prompt is required' });
    const negativePrompt = clampText(body.negativePrompt, 600).trim();
    const style = IMAGE_STYLES[body.style] !== undefined ? body.style : 'none';
    const width = clampSize(body.width, 1024);
    const height = clampSize(body.height, 1024);
    const seed = body.seed === undefined || body.seed === null || body.seed === ''
      ? Math.floor(Math.random() * 1e9)
      : Math.abs(parseInt(String(body.seed), 10) || 0);
    const provider = ['flux', 'pollinations', 'horde'].includes(body.provider) ? body.provider : 'flux';

    const claim = await claimRequest(body.requestId, user && user.id, 'image');
    if (!claim.ok) return json(res, 409, { error: 'Duplicate request ignored.', duplicate: true });

    const styleText = style !== 'none' ? `, ${IMAGE_STYLES[style]}` : '';
    // Negative prompts are not supported by the keyless endpoints; state it once, politely.
    const fullPrompt = negativePrompt ? `${prompt}${styleText}. Avoid: ${negativePrompt}` : `${prompt}${styleText}`;

    if (provider === 'horde') {
      const requested = HORDE_IMAGE_MODELS.find((m) => m.id === body.hordeModel);
      const models = requested ? [requested.id] : ['AlbedoBase XL (SDXL)', 'AbsoluteReality', 'Deliberate Inpainting'];
      const hordeBody = {
        prompt: fullPrompt,
        models,
        params: {
          width: Math.round(width / 64) * 64,
          height: Math.round(height / 64) * 64,
          steps: 22,
          cfg_scale: 7.5,
          n: 1,
          seed: String(seed),
        },
        nsfw: false,
        censor_nsfw: true,
        trusted_workers: false,
        r2: false,
      };
      const sub = await fetchWithTimeout(`${HORDE_IMAGE_URL}/generate/async`, {
        method: 'POST', headers: hordeHeaders(), body: JSON.stringify(hordeBody),
      }, 25000);
      const data = await sub.json().catch(() => ({}));
      if (!sub.ok || !data.id) {
        throw httpError(sub.status === 429 ? 429 : 502, (data && (data.message || JSON.stringify(data.errors))) || 'Community GPU queue rejected the job');
      }
      const secret = randomId();
      await supabase.from('jobs').insert({
        id: randomId(), user_id: user ? user.id : null, kind: 'image', external_id: data.id,
        secret, status: 'pending',
        payload: { prompt, negativePrompt, style, width, height, seed: String(seed) },
      });
      return json(res, 202, {
        status: 'pending', jobId: data.id, secret, provider: 'horde',
        message: 'Queued on a free community GPU. This can take several minutes.',
      });
    }

    const out = provider === 'flux'
      ? await fluxImage(fullPrompt, width, height, seed)
      : await pollinationsImage(fullPrompt, width, height, seed);
    const modelName = provider === 'flux' ? 'FLUX.1 schnell' : 'sana';
    const { path, url: publicUrl } = await storeImage(out.buffer, out.mime, user && user.id);
    const image = await saveImageRow(user && user.id, {
      prompt, negative_prompt: negativePrompt, style, mode: 'generate', provider,
      model: modelName, width, height, seed: String(seed), url: publicUrl, storage_path: path,
      meta: { negativeApplied: negativePrompt ? 'prompt-clause' : 'none' },
    });
    return json(res, 200, { url: publicUrl, image, provider, model: modelName, seed, width, height });
  } catch (err) {
    console.error('image-generate error:', err.message);
    return json(res, err.status || 500, {
      error: err.message,
      code: err.code || 'ERROR',
      retryAfter: err.retryAfter,
      fallback: err.fallback,
    });
  }
}
