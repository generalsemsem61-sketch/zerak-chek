export interface Conversation {
  id: string;
  title: string;
  model: string;
  pinned?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string | null;
  status?: 'complete' | 'partial' | 'error';
  meta?: Record<string, unknown>;
  created_at: string;
}

export interface Memory {
  id: string;
  content: string;
  source: 'manual' | 'auto';
  enabled: boolean;
  created_at: string;
}

export interface ImageRecord {
  id: string;
  url: string;
  prompt?: string;
  negative_prompt?: string;
  style?: string;
  mode?: string;
  provider?: string;
  model?: string;
  width?: number | null;
  height?: number | null;
  seed?: string | null;
  source_url?: string | null;
  favorite?: boolean;
  meta?: Record<string, unknown>;
  created_at: string;
  storage_path?: string | null;
  parent_id?: string | null;
}

export interface Profile {
  user_id: string;
  display_name?: string;
  email?: string;
  language: 'en' | 'ar';
  theme: 'dark' | 'light' | 'system';
  default_model: string;
  memory_enabled: boolean;
  lite_mode: boolean;
}
