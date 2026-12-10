// Image gallery: list, save (upload to storage), favourite, delete.
import {
  cors, json, getUser, clientIp, rateLimit, clampText, storeImage, saveImageRow,
  detectImageMime, MAX_IMAGE_BYTES,
} from '../server/helpers.js';
import supabase from './db-client.js';

export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  if (cors(req, res)) return;
  const user = await getUser(req);

  try {
    if (req.method === 'GET') {
      if (!user) return json(res, 200, []);
      const limit = Math.min(200, Math.max(1, Number((req.query && req.query.limit) || 60)));
      const { data, error } = await supabase
        .from('images').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(limit);
      if (error) throw error;
      return json(res, 200, data || []);
    }

    if (req.method === 'POST') {
      const ip = clientIp(req);
      const limit = rateLimit(`img-save:${user ? user.id : ip}`, 25, 60 * 1000);
      if (!limit.ok) return json(res, 429, { error: `Too many uploads. Wait ${limit.retryAfter}s.`, retryAfter: limit.retryAfter });

      const body = req.body && typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      if (!body.imageBase64) return json(res, 400, { error: 'imageBase64 is required' });
      const buffer = Buffer.from(String(body.imageBase64), 'base64');
      if (!buffer.length) return json(res, 400, { error: 'Invalid image data' });
      if (buffer.length > MAX_IMAGE_BYTES) return json(res, 413, { error: 'Image is larger than 4.5 MB. Save a smaller version.' });
      const mime = detectImageMime(buffer);
      if (!mime) return json(res, 400, { error: 'Only JPEG, PNG, WebP or GIF images are accepted' });

      const { path, url } = await storeImage(buffer, mime, user && user.id);
      const row = await saveImageRow(user && user.id, {
        prompt: clampText(body.prompt, 2000),
        negative_prompt: clampText(body.negativePrompt ?? body.negative_prompt, 1000),
        style: clampText(body.style, 40),
        mode: clampText(body.mode || 'generate', 40),
        provider: clampText(body.provider, 60),
        model: clampText(body.model, 120),
        width: Number(body.width) || null,
        height: Number(body.height) || null,
        seed: body.seed === undefined || body.seed === null ? null : String(body.seed).slice(0, 32),
        source_url: body.sourceUrl || body.source_url ? clampText(body.sourceUrl || body.source_url, 500) : null,
        url,
        storage_path: path,
        parent_id: body.parentId || body.parent_id || null,
        meta: body.meta && typeof body.meta === 'object' ? body.meta : {},
      });
      return json(res, 201, { url, path, image: row });
    }

    if (req.method === 'PATCH') {
      if (!user) return json(res, 401, { error: 'Authentication required' });
      const body = req.body || {};
      if (!body.id) return json(res, 400, { error: 'id is required' });
      const { data, error } = await supabase
        .from('images').update({ favorite: !!body.favorite }).eq('id', body.id).eq('user_id', user.id).select('*').maybeSingle();
      if (error) throw error;
      if (!data) return json(res, 404, { error: 'Image not found' });
      return json(res, 200, data);
    }

    if (req.method === 'DELETE') {
      if (!user) return json(res, 401, { error: 'Authentication required' });
      const body = req.body || {};
      const id = body.id || (req.query && req.query.id);
      if (!id) return json(res, 400, { error: 'id is required' });
      const { data } = await supabase.from('images').select('storage_path').eq('id', id).eq('user_id', user.id).maybeSingle();
      if (data && data.storage_path) await supabase.storage.from('zerak-images').remove([data.storage_path]).then(() => {}, () => {});
      const { error } = await supabase.from('images').delete().eq('id', id).eq('user_id', user.id);
      if (error) throw error;
      return json(res, 200, { ok: true });
    }

    return json(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    console.error('images error:', err.message);
    return json(res, err.status || 500, { error: err.message });
  }
}
