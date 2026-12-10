import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api, ApiError, newRequestId, pollChatJob, streamChat } from '../lib/api';
import { guestStore } from '../lib/localStore';
import type { Conversation, ImageRecord, Memory, Message } from '../lib/types';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

type Length = 'short' | 'medium' | 'long';

interface StreamStatus {
  state: 'idle' | 'queued' | 'generating' | 'pending';
  queue?: number;
  eta?: number;
  provider?: string;
  model?: string;
  dropped?: number;
}

interface WorkspaceValue {
  conversations: Conversation[];
  activeId: string | null;
  messages: Message[];
  loadingConversations: boolean;
  loadingMessages: boolean;
  streaming: boolean;
  status: StreamStatus;
  cooldown: number;
  memories: Memory[];
  memoryEnabled: boolean;
  images: ImageRecord[];
  model: string;
  responseLength: Length;
  setModel: (m: string) => void;
  setResponseLength: (l: Length) => void;
  setMemoryEnabled: (v: boolean) => void;
  selectConversation: (id: string | null) => Promise<void>;
  newConversation: () => void;
  renameConversation: (id: string, title: string) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;
  togglePin: (id: string) => Promise<void>;
  sendMessage: (text: string) => Promise<void>;
  stopGeneration: () => void;
  regenerate: (assistantId: string) => Promise<void>;
  editMessage: (id: string, content: string) => Promise<void>;
  deleteMessage: (id: string) => Promise<void>;
  addMemory: (content: string) => Promise<void>;
  updateMemory: (id: string, patch: Partial<Memory>) => Promise<void>;
  deleteMemory: (id: string) => Promise<void>;
  addImage: (record: ImageRecord) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  deleteImage: (id: string) => Promise<void>;
  refreshImages: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceValue | null>(null);

const nowIso = () => new Date().toISOString();
const makeId = () => (crypto.randomUUID ? crypto.randomUUID() : `m-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, isGuest, profile } = useAuth();
  const { push } = useToast();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [status, setStatus] = useState<StreamStatus>({ state: 'idle' });
  const [cooldown, setCooldown] = useState(0);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [memoryEnabled, setMemoryEnabledState] = useState(true);
  const [images, setImages] = useState<ImageRecord[]>([]);
  const [model, setModelState] = useState('auto');
  const [responseLength, setResponseLength] = useState<Length>('medium');

  const abortRef = useRef<AbortController | null>(null);
  const streamTargetRef = useRef<string | null>(null);
  const bufferRef = useRef<string>('');
  const flushTimer = useRef<number | null>(null);
  const messagesRef = useRef<Message[]>([]);
  messagesRef.current = messages;
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;

  // ---------------------------------------------------------------- loading
  const loadConversations = useCallback(async () => {
    setLoadingConversations(true);
    try {
      if (isGuest) {
        setConversations(guestStore.listConversations());
      } else {
        setConversations(await api<Conversation[]>('/api/conversations'));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingConversations(false);
    }
  }, [isGuest]);

  const loadMemories = useCallback(async () => {
    try {
      setMemories(isGuest ? guestStore.listMemories() : await api<Memory[]>('/api/memories'));
    } catch (err) {
      console.error(err);
    }
  }, [isGuest]);

  const refreshImages = useCallback(async () => {
    try {
      setImages(isGuest ? guestStore.listImages() : await api<ImageRecord[]>('/api/images?limit=120'));
    } catch (err) {
      console.error(err);
    }
  }, [isGuest]);

  useEffect(() => {
    setActiveId(null);
    setMessages([]);
    loadConversations();
    loadMemories();
    refreshImages();
  }, [user, loadConversations, loadMemories, refreshImages]);

  useEffect(() => {
    if (profile) {
      if (profile.default_model) setModelState(profile.default_model);
      setMemoryEnabledState(profile.memory_enabled !== false);
    }
  }, [profile]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const setModel = useCallback((m: string) => {
    setModelState(m);
    try { localStorage.setItem('zerak.model', JSON.stringify(m)); } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('zerak.model');
      if (saved) setModelState(JSON.parse(saved));
    } catch { /* ignore */ }
  }, []);

  const setMemoryEnabled = useCallback((v: boolean) => {
    setMemoryEnabledState(v);
    try { localStorage.setItem('zerak.memory', JSON.stringify(v)); } catch { /* ignore */ }
  }, []);

  // ------------------------------------------------------------ persistence
  const persistMessages = useCallback(
    async (convId: string, msgs: Message[], title?: string) => {
      if (isGuest) {
        guestStore.addMessages(convId, msgs);
        if (title) guestStore.updateConversation(convId, { title });
        return;
      }
      try {
        await api('/api/messages', { method: 'POST', body: { conversationId: convId, messages: msgs, title } });
      } catch (err) {
        console.error('save messages failed', err);
        push('Your message could not be saved to the database.', 'error');
      }
    },
    [isGuest, push]
  );

  const patchMessageRemote = useCallback(
    async (id: string, patch: Partial<Message>) => {
      if (isGuest) guestStore.updateMessage(id, patch);
      else {
        try { await api('/api/messages', { method: 'PATCH', body: { id, ...patch } }); } catch (err) { console.error(err); }
      }
    },
    [isGuest]
  );

  const removeMessageRemote = useCallback(
    async (id: string) => {
      if (isGuest) guestStore.deleteMessage(id);
      else {
        try { await api('/api/messages', { method: 'DELETE', body: { id } }); } catch (err) { console.error(err); }
      }
    },
    [isGuest]
  );

  // ------------------------------------------------------------ conversation
  const selectConversation = useCallback(
    async (id: string | null) => {
      setActiveId(id);
      if (!id) {
        setMessages([]);
        return;
      }
      setLoadingMessages(true);
      try {
        if (isGuest) setMessages(guestStore.listMessages(id));
        else setMessages(await api<Message[]>(`/api/messages?conversationId=${encodeURIComponent(id)}`));
      } catch (err) {
        console.error(err);
        push('Could not load this conversation.', 'error');
      } finally {
        setLoadingMessages(false);
      }
    },
    [isGuest, push]
  );

  const newConversation = useCallback(() => {
    abortRef.current?.abort();
    setActiveId(null);
    setMessages([]);
  }, []);

  const createConversation = useCallback(
    async (title: string): Promise<Conversation> => {
      if (isGuest) {
        const conv = guestStore.createConversation(model);
        guestStore.updateConversation(conv.id, { title });
        setConversations(guestStore.listConversations());
        return { ...conv, title };
      }
      const conv = await api<Conversation>('/api/conversations', { method: 'POST', body: { title, model } });
      setConversations((prev) => [conv, ...prev]);
      return conv;
    },
    [isGuest, model]
  );

  const renameConversation = useCallback(
    async (id: string, title: string) => {
      const clean = title.trim().slice(0, 120) || 'New conversation';
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title: clean } : c)));
      if (isGuest) guestStore.updateConversation(id, { title: clean });
      else await api('/api/conversations', { method: 'PATCH', body: { id, title: clean } });
    },
    [isGuest]
  );

  const deleteConversation = useCallback(
    async (id: string) => {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeIdRef.current === id) {
        setActiveId(null);
        setMessages([]);
      }
      if (isGuest) guestStore.deleteConversation(id);
      else await api('/api/conversations', { method: 'DELETE', body: { id } });
    },
    [isGuest]
  );

  const togglePin = useCallback(
    async (id: string) => {
      const conv = conversations.find((c) => c.id === id);
      if (!conv) return;
      const pinned = !conv.pinned;
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, pinned } : c)));
      if (isGuest) guestStore.updateConversation(id, { pinned });
      else await api('/api/conversations', { method: 'PATCH', body: { id, pinned } });
    },
    [conversations, isGuest]
  );

  // ------------------------------------------------------------------ chat
  const flushBuffer = useCallback(() => {
    if (flushTimer.current) {
      window.clearTimeout(flushTimer.current);
      flushTimer.current = null;
    }
    const text = bufferRef.current;
    const target = streamTargetRef.current;
    if (!target) return;
    setMessages((prev) => prev.map((m) => (m.id === target ? { ...m, content: text } : m)));
  }, []);

  const scheduleFlush = useCallback(() => {
    if (flushTimer.current) return;
    flushTimer.current = window.setTimeout(() => {
      flushTimer.current = null;
      flushBuffer();
    }, 70);
  }, [flushBuffer]);

  const runAssistant = useCallback(
    async (convId: string, history: Message[], assistantId: string) => {
      const controller = new AbortController();
      abortRef.current = controller;
      streamTargetRef.current = assistantId;
      bufferRef.current = '';
      setStreaming(true);
      setStatus({ state: 'queued' });

      const memory = memoryEnabled ? memories.filter((m) => m.enabled).map((m) => m.content) : [];
      const payload = {
        messages: history.map((m) => ({ role: m.role, content: m.content })),
        model,
        memory,
        responseLength,
        requestId: newRequestId(),
      };

      let finalText = '';
      let finished = false;
      const pendingRef: { current: { jobId: string; secret: string } | null } = { current: null };

      try {
        await streamChat(
          payload,
          {
            onMeta: (d) => {
              setStatus((s) => ({ ...s, provider: String(d.provider || ''), model: String(d.model || ''), dropped: Number(d.droppedMessages || 0) }));
              if (d.provider === 'pollinations') {
                setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, meta: { ...(m.meta || {}), stream: 'native' } } : m)));
              }
            },
            onStatus: (d) => setStatus((s) => ({
              ...s,
              state: d.state === 'generating' ? 'generating' : 'queued',
              queue: d.queue === undefined ? s.queue : Number(d.queue),
              eta: d.eta === undefined ? s.eta : Number(d.eta),
            })),
            onDelta: (text) => {
              bufferRef.current += text;
              finalText = bufferRef.current;
              setStatus((s) => (s.state === 'generating' ? s : { ...s, state: 'generating' }));
              scheduleFlush();
            },
            onPending: (d) => { pendingRef.current = d; },
            onDone: (d) => {
              finished = true;
              setStatus((s) => ({ ...s, state: 'idle', provider: String(d.provider || s.provider || ''), model: String(d.model || s.model || '') }));
            },
            onError: (d) => {
              const err = new ApiError(String(d.error || 'The request failed'), 500, d);
              throw err;
            },
          },
          controller.signal
        );

        // Long community-GPU job: keep polling until it finishes.
        while (pendingRef.current && !controller.signal.aborted) {
          setStatus((s) => ({ ...s, state: 'pending' }));
          await new Promise((r) => setTimeout(r, 2500));
          const job = pendingRef.current;
          const res = await pollChatJob(job.jobId, job.secret, controller.signal);
          if (res.status === 'done' && res.text) {
            finalText = res.text;
            bufferRef.current = finalText;
            setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, content: finalText, model: res.model || m.model } : m)));
            finished = true;
            break;
          }
          if (res.status === 'error') throw new ApiError(res.error || 'Generation failed', 502);
          setStatus((s) => ({ ...s, queue: res.queue, eta: res.eta }));
        }
      } catch (err) {
        const aborted = controller.signal.aborted || (err as Error)?.name === 'AbortError';
        flushBuffer();
        const partial = bufferRef.current;
        if (aborted) {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, status: 'partial', content: partial || m.content } : m))
          );
          await patchMessageRemote(assistantId, { status: 'partial', content: partial });
          setStatus({ state: 'idle' });
          return;
        }
        const apiErr = err as ApiError;
        const retryAfter = Number(apiErr?.data?.retryAfter || 0);
        if (retryAfter) setCooldown(retryAfter);
        const message = apiErr?.message || 'The request failed.';
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, status: 'error', content: partial || '', meta: { ...(m.meta || {}), error: message } }
              : m
          )
        );
        await patchMessageRemote(assistantId, { status: 'error', content: partial || '', meta: { error: message } });
        push(message, 'error', 8000);
        setStatus({ state: 'idle' });
        return;
      } finally {
        if (flushTimer.current) {
          window.clearTimeout(flushTimer.current);
          flushTimer.current = null;
        }
        streamTargetRef.current = null;
        abortRef.current = null;
        setStreaming(false);
      }

      if (finished) {
        const finalMsg: Message = {
          id: assistantId,
          conversation_id: convId,
          role: 'assistant',
          content: finalText,
          status: 'complete',
          created_at: nowIso(),
        };
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, content: finalText, status: 'complete' } : m)));
        await patchMessageRemote(assistantId, { status: 'complete', content: finalText });
        if (!isGuest) {
          // first save created the row; nothing else to do
        }
        setStatus({ state: 'idle' });
      }
    },
    [isGuest, memories, memoryEnabled, model, patchMessageRemote, push, responseLength, scheduleFlush, flushBuffer]
  );

  const sendMessage = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean || streaming) return;

      let convId = activeIdRef.current;
      let title: string | undefined;
      if (!convId) {
        title = clean.replace(/\s+/g, ' ').slice(0, 48);
        const conv = await createConversation(title);
        convId = conv.id;
        setActiveId(conv.id);
      } else if (messagesRef.current.length === 0) {
        title = clean.replace(/\s+/g, ' ').slice(0, 48);
        setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, title: title! } : c)));
        if (isGuest) guestStore.updateConversation(convId, { title });
        else await api('/api/conversations', { method: 'PATCH', body: { id: convId, title } }).catch(() => {});
      }

      const userMsg: Message = {
        id: makeId(),
        conversation_id: convId,
        role: 'user',
        content: clean,
        status: 'complete',
        created_at: nowIso(),
      };
      const assistantMsg: Message = {
        id: makeId(),
        conversation_id: convId,
        role: 'assistant',
        content: '',
        status: 'partial',
        model,
        created_at: nowIso(),
      };
      const history = [...messagesRef.current, userMsg];
      setMessages([...history, assistantMsg]);
      await persistMessages(convId, [userMsg, assistantMsg], title);
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, updated_at: nowIso(), title: title || c.title } : c))
      );
      await runAssistant(convId, history, assistantMsg.id);
    },
    [createConversation, isGuest, model, persistMessages, runAssistant, streaming]
  );

  const stopGeneration = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const regenerate = useCallback(
    async (assistantId: string) => {
      if (streaming) return;
      const idx = messagesRef.current.findIndex((m) => m.id === assistantId);
      if (idx < 0) return;
      const convId = messagesRef.current[idx].conversation_id;
      const history = messagesRef.current.slice(0, idx);
      const newAssistant: Message = {
        id: makeId(),
        conversation_id: convId,
        role: 'assistant',
        content: '',
        status: 'partial',
        model,
        created_at: nowIso(),
      };
      setMessages([...history, newAssistant]);
      await removeMessageRemote(assistantId);
      await persistMessages(convId, [newAssistant]);
      await runAssistant(convId, history, newAssistant.id);
    },
    [model, persistMessages, removeMessageRemote, runAssistant, streaming]
  );

  const editMessage = useCallback(
    async (id: string, content: string) => {
      if (streaming) return;
      const idx = messagesRef.current.findIndex((m) => m.id === id);
      if (idx < 0) return;
      const convId = messagesRef.current[idx].conversation_id;
      const after = messagesRef.current.slice(idx + 1);
      const updated: Message = { ...messagesRef.current[idx], content };
      const history = [...messagesRef.current.slice(0, idx), updated];
      const newAssistant: Message = {
        id: makeId(),
        conversation_id: convId,
        role: 'assistant',
        content: '',
        status: 'partial',
        model,
        created_at: nowIso(),
      };
      setMessages([...history, newAssistant]);
      await patchMessageRemote(id, { content });
      for (const m of after) await removeMessageRemote(m.id);
      await persistMessages(convId, [newAssistant]);
      await runAssistant(convId, history, newAssistant.id);
    },
    [model, patchMessageRemote, persistMessages, removeMessageRemote, runAssistant, streaming]
  );

  const deleteMessage = useCallback(
    async (id: string) => {
      setMessages((prev) => prev.filter((m) => m.id !== id));
      await removeMessageRemote(id);
    },
    [removeMessageRemote]
  );

  // --------------------------------------------------------------- memory
  const addMemory = useCallback(
    async (content: string) => {
      const clean = content.trim().slice(0, 240);
      if (!clean) return;
      if (isGuest) {
        const m = guestStore.addMemory(clean);
        setMemories(guestStore.listMemories());
        void m;
      } else {
        const m = await api<Memory>('/api/memories', { method: 'POST', body: { content: clean } });
        setMemories((prev) => [...prev, m]);
      }
    },
    [isGuest]
  );

  const updateMemory = useCallback(
    async (id: string, patch: Partial<Memory>) => {
      setMemories((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
      if (isGuest) guestStore.updateMemory(id, patch);
      else await api('/api/memories', { method: 'PATCH', body: { id, ...patch } });
    },
    [isGuest]
  );

  const deleteMemory = useCallback(
    async (id: string) => {
      setMemories((prev) => prev.filter((m) => m.id !== id));
      if (isGuest) guestStore.deleteMemory(id);
      else await api('/api/memories', { method: 'DELETE', body: { id } });
    },
    [isGuest]
  );

  // --------------------------------------------------------------- images
  const addImage = useCallback(
    async (record: ImageRecord) => {
      setImages((prev) => [record, ...prev.filter((i) => i.id !== record.id)]);
      if (isGuest) guestStore.addImage(record);
    },
    [isGuest]
  );

  const toggleFavorite = useCallback(
    async (id: string) => {
      const img = images.find((i) => i.id === id);
      if (!img) return;
      const favorite = !img.favorite;
      setImages((prev) => prev.map((i) => (i.id === id ? { ...i, favorite } : i)));
      if (isGuest) guestStore.updateImage(id, { favorite });
      else await api('/api/images', { method: 'PATCH', body: { id, favorite } }).catch(() => {});
    },
    [images, isGuest]
  );

  const deleteImage = useCallback(
    async (id: string) => {
      setImages((prev) => prev.filter((i) => i.id !== id));
      if (isGuest) guestStore.deleteImage(id);
      else await api('/api/images', { method: 'DELETE', body: { id } }).catch(() => {});
    },
    [isGuest]
  );

  const value = useMemo<WorkspaceValue>(
    () => ({
      conversations, activeId, messages, loadingConversations, loadingMessages, streaming, status, cooldown,
      memories, memoryEnabled, images, model, responseLength,
      setModel, setResponseLength, setMemoryEnabled,
      selectConversation, newConversation, renameConversation, deleteConversation, togglePin,
      sendMessage, stopGeneration, regenerate, editMessage, deleteMessage,
      addMemory, updateMemory, deleteMemory,
      addImage, toggleFavorite, deleteImage, refreshImages,
    }),
    [
      conversations, activeId, messages, loadingConversations, loadingMessages, streaming, status, cooldown,
      memories, memoryEnabled, images, model, responseLength,
      setModel, setMemoryEnabled, selectConversation, newConversation, renameConversation, deleteConversation,
      togglePin, sendMessage, stopGeneration, regenerate, editMessage, deleteMessage,
      addMemory, updateMemory, deleteMemory, addImage, toggleFavorite, deleteImage, refreshImages,
    ]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
