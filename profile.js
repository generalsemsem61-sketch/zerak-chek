// Profile + preferences, data export and full data deletion (privacy).
import { cors, json, getUser, clampText } from '../server/helpers.js';
import supabase from './db-client.js';

async function ensureProfile(user) {
  const { data } = await supabase.from('profiles').select('*').eq('user_id', user.id).maybeSingle();
  if (data) return data;
  const name = (user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || (user.email || '').split('@')[0];
  const { data: created, error } = await supabase
    .from('profiles')
    .insert({ user_id: user.id, display_name: clampText(name, 80), language: 'en', theme: 'dark', default_model: 'auto', memory_enabled: true, lite_mode: false })
    .select('*').single();
  if (error) throw error;
  return created;
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  const user = await getUser(req);
  if (!user) return json(res, 401, { error: 'Authentication required' });

  try {
    if (req.method === 'GET') {
      if (req.query && req.query.export === '1') {
        const [conversations, messages, memories, images] = await Promise.all([
          supabase.from('conversations').select('*').eq('user_id', user.id),
          supabase.from('messages').select('*').eq('user_id', user.id),
          supabase.from('memories').select('*').eq('user_id', user.id),
          supabase.from('images').select('*').eq('user_id', user.id),
        ]);
        return json(res, 200, {
          exported_at: new Date().toISOString(),
          account: { id: user.id, email: user.email, created_at: user.created_at },
          conversations: conversations.data || [],
          messages: messages.data || [],
          memories: memories.data || [],
          images: images.data || [],
        });
      }
      const profile = await ensureProfile(user);
      return json(res, 200, { ...profile, email: user.email });
    }

    if (req.method === 'PATCH') {
      const body = req.body || {};
      await ensureProfile(user);
      const patch = { updated_at: new Date().toISOString() };
      if (typeof body.display_name === 'string') patch.display_name = clampText(body.display_name, 80);
      if (body.language === 'ar' || body.language === 'en') patch.language = body.language;
      if (body.theme === 'dark' || body.theme === 'light' || body.theme === 'system') patch.theme = body.theme;
      if (typeof body.default_model === 'string') patch.default_model = clampText(body.default_model, 60);
      if (typeof body.memory_enabled === 'boolean') patch.memory_enabled = body.memory_enabled;
      if (typeof body.lite_mode === 'boolean') patch.lite_mode = body.lite_mode;
      const { data, error } = await supabase
        .from('profiles').update(patch).eq('user_id', user.id).select('*').single();
      if (error) throw error;
      return json(res, 200, data);
    }

    if (req.method === 'DELETE') {
      // Delete every row owned by this user (images are also removed from storage).
      const { data: imgs } = await supabase.from('images').select('storage_path').eq('user_id', user.id);
      const paths = (imgs || []).map((i) => i.storage_path).filter(Boolean);
      if (paths.length) await supabase.storage.from('zerak-images').remove(paths).then(() => {}, () => {});
      await Promise.all([
        supabase.from('messages').delete().eq('user_id', user.id),
        supabase.from('conversations').delete().eq('user_id', user.id),
        supabase.from('memories').delete().eq('user_id', user.id),
        supabase.from('images').delete().eq('user_id', user.id),
        supabase.from('profiles').delete().eq('user_id', user.id),
      ]);
      return json(res, 200, { ok: true });
    }

    return json(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    console.error('profile error:', err.message);
    return json(res, 500, { error: err.message });
  }
}
