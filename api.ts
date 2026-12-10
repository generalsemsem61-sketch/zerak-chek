import supabase from './supabase';

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export async function authHeaders(): Promise<Record<string, string>> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(await authHeaders()) };
  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text.slice(0, 300) };
  }
  if (!res.ok) {
    const d = (data || {}) as Record<string, unknown>;
    throw new ApiError((d.error as string) || `Request failed (${res.status})`, res.status, d);
  }
  return data as T;
}

export interface StreamHandlers {
  onMeta?: (d: Record<string, unknown>) => void;
  onStatus?: (d: Record<string, unknown>) => void;
  onDelta?: (text: string) => void;
  onPending?: (d: { jobId: string; secret: string }) => void;
  onDone?: (d: Record<string, unknown>) => void;
  onError?: (d: Record<string, unknown>) => void;
}

/** POST a chat request and consume the Server-Sent Events stream. */
export async function streamChat(
  body: Record<string, unknown>,
  handlers: StreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(await authHeaders()) };
  const res = await fetch('/api/chat', { method: 'POST', headers, body: JSON.stringify(body), signal });

  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => '');
    let data: Record<string, unknown> = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text.slice(0, 300) }; }
    throw new ApiError((data.error as string) || `Chat request failed (${res.status})`, res.status, data);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';
    for (const chunk of chunks) {
      const lines = chunk.split('\n');
      let event = 'message';
      let dataLine = '';
      for (const line of lines) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
      }
      if (!dataLine) continue;
      let parsed: Record<string, unknown>;
      try { parsed = JSON.parse(dataLine); } catch { continue; }
      if (event === 'meta') handlers.onMeta?.(parsed);
      else if (event === 'status') handlers.onStatus?.(parsed);
      else if (event === 'delta') handlers.onDelta?.(String(parsed.text || ''));
      else if (event === 'pending') handlers.onPending?.(parsed as { jobId: string; secret: string });
      else if (event === 'done') handlers.onDone?.(parsed);
      else if (event === 'error') handlers.onError?.(parsed);
    }
  }
}

/** Poll a long-running community-GPU text job that outlived the serverless budget. */
export async function pollChatJob(jobId: string, secret: string, signal?: AbortSignal) {
  const headers = await authHeaders();
  const res = await fetch(`/api/chat?job=${encodeURIComponent(jobId)}&secret=${encodeURIComponent(secret)}`, { headers, signal });
  return (await res.json()) as { status: 'pending' | 'done' | 'error'; text?: string; model?: string; queue?: number; eta?: number; error?: string };
}

export function newRequestId() {
  return (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID() : `r-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
