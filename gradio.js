// Minimal Gradio 5 REST client for public Hugging Face Spaces (free, keyless).
import { fetchWithTimeout, httpError } from './helpers.js';

export async function gradioUpload(space, buffer, mime) {
  const form = new FormData();
  form.append('files', new Blob([buffer], { type: mime }), `input.${(mime.split('/')[1] || 'jpg').replace('+xml', '')}`);
  const res = await fetchWithTimeout(`${space}/gradio_api/upload`, { method: 'POST', body: form }, 30000);
  if (!res.ok) throw httpError(502, `Upload to the free GPU service failed (${res.status})`);
  const data = await res.json();
  const path = Array.isArray(data) ? data[0] : data && data.path;
  if (!path) throw httpError(502, 'Upload to the free GPU service failed');
  return path;
}

export async function gradioCall(space, endpoint, data, timeoutMs) {
  const callRes = await fetchWithTimeout(`${space}/gradio_api/call${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data }),
  }, 25000);
  const callJson = await callRes.json().catch(() => ({}));
  if (!callRes.ok || !callJson.event_id) {
    throw httpError(502, callJson.detail || callJson.error || `The free GPU service rejected the request (${callRes.status})`);
  }
  const streamRes = await fetchWithTimeout(`${space}/gradio_api/call${endpoint}/${callJson.event_id}`, {}, timeoutMs);
  const text = await streamRes.text();
  const complete = text.match(/event:\s*complete\ndata:\s*([\s\S]*?)(?:\n\n|$)/);
  if (complete) {
    try {
      return JSON.parse(complete[1]);
    } catch {
      throw httpError(502, 'Could not read the result from the GPU service');
    }
  }
  const errorMatch = text.match(/event:\s*error\ndata:\s*([\s\S]*?)(?:\n\n|$)/);
  if (errorMatch) {
    let msg = errorMatch[1].trim();
    try { msg = JSON.parse(msg); } catch { /* keep raw */ }
    throw httpError(502, String(msg).slice(0, 300) || 'The free GPU service returned an error');
  }
  throw httpError(504, 'The free GPU service did not answer in time. It is a shared community machine - please retry.');
}

export function firstUrl(node) {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = firstUrl(n);
      if (r) return r;
    }
    return null;
  }
  if (typeof node === 'object') {
    if (typeof node.url === 'string') return node.url;
    if (node.image && typeof node.image === 'object') return firstUrl(node.image);
  }
  return null;
}
