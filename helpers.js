// Shared server-side helpers for the ZERAK GPT API routes.
// NOTE: every provider used here is keyless / free. No paid API is ever called.
import supabase from '../api/db-client.js';

export const MAX_IMAGE_BYTES = 4.5 * 1024 * 1024;
export const STORAGE_BUCKET = 'zerak-images';

export function cors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function json(res, status, data) {
  return res.status(status).json(data);
}

export function clientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length) return xff.split(',')[0].trim().slice(0, 64);
  const real = req.headers['x-real-ip'];
  if (typeof real === 'string' && real.length) return real.slice(0, 64);
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

export async function getUser(req) {
  const header = req.headers.authorization || '';
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data || !data.user) return null;
    return data.user;
  } catch {
    return null;
  }
}

/** In-memory limiter. Serverless instances are ephemeral, so this is a soft guard;
 *  the real hard limits are the upstream free-tier limits, which we surface to the user. */
const buckets = new Map();
export function rateLimit(key, max, windowMs) {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (now > v.reset) buckets.delete(k);
  }
  const b = buckets.get(key);
  if (!b || now > b.reset) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return { ok: true, remaining: max - 1 };
  }
  b.count += 1;
  if (b.count > max) return { ok: false, retryAfter: Math.max(1, Math.ceil((b.reset - now) / 1000)) };
  return { ok: true, remaining: max - b.count };
}

/** Duplicate-request guard: request_id is the primary key of request_log. */
export async function claimRequest(requestId, userId, kind) {
  if (!requestId) return { ok: true };
  const key = String(requestId).slice(0, 120);
  const { error } = await supabase.from('request_log').insert({
    request_id: key,
    user_id: userId || null,
    kind: kind || 'unknown',
  });
  if (error) {
    if (error.code === '23505') return { ok: false, duplicate: true };
    console.warn('claimRequest warning:', error.message);
  }
  // opportunistic cleanup (keeps the table small without a cron)
  if (Math.random() < 0.02) {
    const cutoff = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    supabase.from('request_log').delete().lt('created_at', cutoff).then(() => {}, () => {});
  }
  return { ok: true };
}

export function clampText(value, max) {
  if (typeof value !== 'string') return '';
  // strip control characters, keep newlines/tabs
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').slice(0, max);
}

/** Remove chat-template tokens from untrusted text so user content cannot forge roles. */
export function stripTemplateTokens(text) {
  return String(text || '')
    .replace(/<\|im_(start|end)\|>/gi, '')
    .replace(/<\|(system|user|assistant|endoftext)\|>/gi, '')
    .replace(/\[\/?(INST|SYS)\]/gi, '');
}

export function fetchWithTimeout(url, options = {}, ms = 30000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { ...options, signal: ctrl.signal }).finally(() => clearTimeout(timer));
}

/** Retry only on network errors / 5xx. Never retries 4xx (rate limits, auth). */
export async function withRetry(fn, { retries = 2, baseDelay = 500, timeoutMs = 30000 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      const status = err && err.status;
      const retryable = !status || status >= 500 || err.name === 'AbortError' || err.name === 'TypeError';
      if (!retryable || attempt === retries) break;
      await new Promise((r) => setTimeout(r, baseDelay * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

export function httpError(status, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  Object.assign(err, extra);
  return err;
}

export function randomId() {
  return (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function detectImageMime(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'image/png';
  if (buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
      buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50) return 'image/webp';
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return 'image/gif';
  return null;
}

/** Upload bytes to the public image bucket and return the public URL. */
export async function storeImage(buffer, mime, userId) {
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : mime === 'image/gif' ? 'gif' : 'jpg';
  const day = new Date().toISOString().slice(0, 10);
  const path = `${userId || 'guest'}/${day}/${randomId()}.${ext}`;
  const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, buffer, {
    contentType: mime,
    upsert: false,
    cacheControl: '31536000',
  });
  if (error) throw httpError(500, `Storage upload failed: ${error.message}`);
  const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path);
  return { path, url: data.publicUrl };
}

export async function saveImageRow(userId, row) {
  if (!userId) return null;
  const { data, error } = await supabase
    .from('images')
    .insert({ user_id: userId, ...row })
    .select('*')
    .single();
  if (error) {
    console.warn('saveImageRow warning:', error.message);
    return null;
  }
  return data;
}
