// Reference image upload with validation (type, size, magic bytes).
import {
  cors, json, getUser, clientIp, rateLimit, storeImage, detectImageMime, MAX_IMAGE_BYTES, clampText,
} from '../server/helpers.js';

export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  const user = await getUser(req);
  const ip = clientIp(req);
  const limit = rateLimit(`upload:${user ? user.id : ip}`, 20, 60 * 1000);
  if (!limit.ok) return json(res, 429, { error: `Too many uploads. Wait ${limit.retryAfter}s.`, retryAfter: limit.retryAfter });

  try {
    const body = req.body && typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    if (!body.fileBase64) return json(res, 400, { error: 'fileBase64 is required' });
    const buffer = Buffer.from(String(body.fileBase64), 'base64');
    if (!buffer.length) return json(res, 400, { error: 'Empty file' });
    if (buffer.length > MAX_IMAGE_BYTES) return json(res, 413, { error: 'File is larger than 4.5 MB. Please choose a smaller image.' });
    const mime = detectImageMime(buffer);
    if (!mime) return json(res, 400, { error: 'Only real JPEG, PNG, WebP or GIF images are accepted' });
    const { path, url } = await storeImage(buffer, mime, user && user.id);
    return json(res, 200, { url, path, name: clampText(body.fileName, 120) });
  } catch (err) {
    console.error('upload error:', err.message);
    return json(res, err.status || 500, { error: err.message });
  }
}
