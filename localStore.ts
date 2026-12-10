// Guest storage. Signed-in users get the database; guests keep everything on device.
import type { Conversation, ImageRecord, Memory, Message } from './types';

const KEY = 'zerak.guest.v1';

interface GuestState {
  conversations: Conversation[];
  messages: Record<string, Message[]>;
  memories: Memory[];
  images: ImageRecord[];
}

const empty = (): GuestState => ({ conversations: [], messages: {}, memories: [], images: [] });

function read(): GuestState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    const parsed = JSON.parse(raw) as Partial<GuestState>;
    return { ...empty(), ...parsed };
  } catch {
    return empty();
  }
}

function write(state: GuestState) {
  try {
    // keep storage small: newest 60 images, newest 40 conversations
    const trimmed: GuestState = {
      ...state,
      images: state.images.slice(0, 60),
      conversations: state.conversations.slice(0, 40),
    };
    localStorage.setItem(KEY, JSON.stringify(trimmed));
  } catch (err) {
    console.warn('guest storage full', err);
  }
}

export const guestStore = {
  listConversations(): Conversation[] {
    return read().conversations.sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
  },
  createConversation(model: string): Conversation {
    const state = read();
    const conv: Conversation = {
      id: crypto.randomUUID(),
      title: 'New conversation',
      model,
      pinned: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    state.conversations.unshift(conv);
    state.messages[conv.id] = [];
    write(state);
    return conv;
  },
  updateConversation(id: string, patch: Partial<Conversation>) {
    const state = read();
    const conv = state.conversations.find((c) => c.id === id);
    if (!conv) return;
    Object.assign(conv, patch, { updated_at: new Date().toISOString() });
    write(state);
  },
  deleteConversation(id: string) {
    const state = read();
    state.conversations = state.conversations.filter((c) => c.id !== id);
    delete state.messages[id];
    write(state);
  },
  listMessages(conversationId: string): Message[] {
    return read().messages[conversationId] || [];
  },
  addMessages(conversationId: string, msgs: Message[]) {
    const state = read();
    const list = state.messages[conversationId] || [];
    for (const m of msgs) {
      const idx = list.findIndex((x) => x.id === m.id);
      if (idx >= 0) list[idx] = m;
      else list.push(m);
    }
    state.messages[conversationId] = list;
    const conv = state.conversations.find((c) => c.id === conversationId);
    if (conv) conv.updated_at = new Date().toISOString();
    write(state);
  },
  updateMessage(id: string, patch: Partial<Message>) {
    const state = read();
    for (const key of Object.keys(state.messages)) {
      const idx = state.messages[key].findIndex((m) => m.id === id);
      if (idx >= 0) {
        state.messages[key][idx] = { ...state.messages[key][idx], ...patch };
        write(state);
        return;
      }
    }
  },
  deleteMessage(id: string) {
    const state = read();
    for (const key of Object.keys(state.messages)) {
      state.messages[key] = state.messages[key].filter((m) => m.id !== id);
    }
    write(state);
  },
  listMemories(): Memory[] {
    return read().memories;
  },
  addMemory(content: string): Memory {
    const state = read();
    const m: Memory = { id: crypto.randomUUID(), content, source: 'manual', enabled: true, created_at: new Date().toISOString() };
    state.memories.push(m);
    write(state);
    return m;
  },
  updateMemory(id: string, patch: Partial<Memory>) {
    const state = read();
    const m = state.memories.find((x) => x.id === id);
    if (m) Object.assign(m, patch);
    write(state);
  },
  deleteMemory(id: string) {
    const state = read();
    state.memories = state.memories.filter((x) => x.id !== id);
    write(state);
  },
  listImages(): ImageRecord[] {
    return read().images;
  },
  addImage(img: ImageRecord) {
    const state = read();
    state.images.unshift(img);
    write(state);
  },
  updateImage(id: string, patch: Partial<ImageRecord>) {
    const state = read();
    const img = state.images.find((x) => x.id === id);
    if (img) Object.assign(img, patch);
    write(state);
  },
  deleteImage(id: string) {
    const state = read();
    state.images = state.images.filter((x) => x.id !== id);
    write(state);
  },
  clear() {
    localStorage.removeItem(KEY);
  },
};
