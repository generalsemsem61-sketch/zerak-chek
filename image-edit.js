// Image editing on free community GPUs (Hugging Face Spaces, no key, no payment).
//  - edit / variation / inpaint / outpaint / background-swap -> FLUX.1-Kontext-Dev
//  - upscale / enhance -> Finegrain Image Enhancer (ControlNet tile upscaler)
// Both are open-weight models hosted as free public demos. If a Space is busy or
// out of anonymous quota we stop and report it - we never fall back to a paid API.
import {
  cors, json, getUser, clientIp, rateLimit, claimRequest, clampText, fetchWithTimeout,
  storeImage, saveImageRow, detectImageMime, MAX_IMAGE_BYTES, httpError,
} from '../server/helpers.js';
import { KONTEXT_SPACE, FINEGRAIN_SPACE } from '../server/models.js';
import { gradioUpload, gradioCall, firstUrl } from '../server/gradio.js';

export const config = { maxDuration: 60 };

const MODE_PROMPTS = {
  edit: (p) => p,
  variation: (p) => `${p ? p + '. ' : ''}Create a variation of this image: keep the same subject and composition, but change the details, lighting and atmosphere.`,
  inpaint: (p) => `${p}. Keep everything outside the described area unchanged.`,
  outpaint: (p) => `${p ? p + '. ' : ''}Extend this picture naturally beyond its original borders: continue the scene seamlessly outward, keep the style, lighting and perspective consistent.`,
  bgswap: (p) => `Replace the background of this image with ${p}. Keep the main subject, its shape and lighting unchanged and realistic.`,
};

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  const user = await getUser(req);
  const ip = clientIp(req);
  const limit = rateLimit(`img-edit:${user ? user.id : ip}`, 12, 60 * 1000);
  if (!limit.ok) return json(res, 429, { error: `Too many requests. Wait ${limit.retryAfter}s.`, retryAfter: limit.retryAfter });

  try {
    const body = req.body && typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const mode = ['edit', 'variation', 'inpaint', 'outpaint', 'bgswap', 'upscale'].includes(body.mode) ? body.mode : 'edit';
    if (!body.imageBase64) return json(res, 400, { error: 'imageBase64 is required' });
    const buffer = Buffer.from(String(body.imageBase64), 'base64');
    if (!buffer.length) return json(res, 400, { error: 'Invalid image data' });
    if (buffer.length > MAX_IMAGE_BYTES) return json(res, 413, { error: 'Source image is larger than 4.5 MB. Use a smaller image.' });
    const mime = detectImageMime(buffer);
    if (!mime) return json(res, 400, { error: 'Only JPEG, PNG, WebP or GIF images are accepted' });

    const rawPrompt = clampText(body.prompt, 1200).trim();
    if (mode !== 'upscale' && !rawPrompt && mode !== 'variation') {
      return json(res, 400, { error: 'Describe what you want to change' });
    }
    const claim = await claimRequest(body.requestId, user && user.id, 'image-edit');
    if (!claim.ok) return json(res, 409, { error: 'Duplicate request ignored.', duplicate: true });

    let space = KONTEXT_SPACE;
    let endpoint = '/infer';
    let data;
    let modelName = 'FLUX.1-Kontext-Dev';

    if (mode === 'upscale') {
      space = FINEGRAIN_SPACE;
      endpoint = '/process';
      const factor = [2, 4].includes(Number(body.upscaleFactor)) ? Number(body.upscaleFactor) : 2;
      data = [
        { path: await gradioUpload(space, buffer, mime), meta: { _type: 'gradio.FileData' } },
        rawPrompt || 'high quality, sharp focus, fine detail, clean edges',
        clampText(body.negativePrompt, 400) || 'blurry, low quality, jpeg artifacts, watermark, text',
        Number.isFinite(Number(body.seed)) ? Number(body.seed) : 42,
        factor, 0.6, 1.0, 6, 112, 144, 0.35, 18, 'DDIM',
      ];
      modelName = `Finegrain Enhancer x${factor}`;
    } else {
      const filePath = await gradioUpload(space, buffer, mime);
      const seed = Number.isFinite(Number(body.seed)) ? Math.abs(Math.floor(Number(body.seed))) : 0;
      data = [
        { path: filePath, meta: { _type: 'gradio.FileData' } },
        (MODE_PROMPTS[mode] || MODE_PROMPTS.edit)(rawPrompt),
        seed,
        false,
        Number(body.guidance) || 2.5,
        Math.min(40, Math.max(12, Number(body.steps) || 28)),
      ];
    }

    const result = await gradioCall(space, endpoint, data, 50000);
    const url = firstUrl(result);
    if (!url) throw httpError(502, 'The free GPU service returned no image');
    const outRes = await fetchWithTimeout(url, {}, 30000);
    if (!outRes.ok) throw httpError(502, 'Could not download the edited image');
    const outBuf = Buffer.from(await outRes.arrayBuffer());
    const outMime = detectImageMime(outBuf) || 'image/webp';
    const { path, url: publicUrl } = await storeImage(outBuf, outMime, user && user.id);
    const image = await saveImageRow(user && user.id, {
      prompt: rawPrompt, negative_prompt: clampText(body.negativePrompt, 600), style: 'none', mode,
      provider: 'huggingface-space', model: modelName, width: null, height: null,
      seed: body.seed === undefined ? null : String(body.seed).slice(0, 32),
      source_url: body.sourceUrl ? clampText(body.sourceUrl, 500) : null,
      url: publicUrl, storage_path: path, meta: { space },
    });
    return json(res, 200, { url: publicUrl, image, provider: 'huggingface-space', model: modelName, mode });
  } catch (err) {
    console.error('image-edit error:', err.message);
    const status = err.status || 500;
    const message = /quota|ZeroGPU|exceeded/i.test(err.message || '')
      ? `The free community GPU quota is exhausted right now (${err.message}). Nothing was charged - try again later or use another tool.`
      : err.message || 'Editing failed';
    return json(res, status >= 400 && status < 600 ? status : 502, { error: message, code: 'EDIT_FAILED' });
  }
}
