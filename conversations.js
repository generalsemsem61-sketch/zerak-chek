// Conversations CRUD (per-user, ownership enforced server-side).
import { cors, json, getUser, clampText } from '../server/helpers.js';
import supabase from './db-client.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  const user = await getUser(req);
  if (!user) return json(res, 401, { error: 'Sign in to save conversations. Guest chats stay on this device.' });

  try {
    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('conversations')
        .select('id,title,model,pinned,created_at,updated_at')
        .eq('user_id', user.id)
        .order('pinned', { ascending: false })
        .order('updated_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return json(res, 200, data || []);
    }

    if (req.method === 'POST') {
      const body = req.body || {};
      const title = clampText(body.title || 'New conversation', 120) || 'New conversation';
      const model = clampText(body.model || 'auto', 60);
      const { data, error } = await supabase
        .from('conversations')
        .insert({ user_id: user.id, title, model, pinned: false })
        .select('*')
        .single();
      if (error) throw error;
      return json(res, 201, data);
    }

    if (req.method === 'PATCH') {
      const body = req.body || {};
      if (!body.id) return json(res, 400, { error: 'id is required' });
      const patch = { updated_at: new Date().toISOString() };
      if (typeof body.title === 'string') patch.title = clampText(body.title, 120) || 'New conversation';
      if (typeof body.pinned === 'boolean') patch.pinned = body.pinned;
      if (typeof body.model === 'string') patch.model = clampText(body.model, 60);
      const { data, error } = await supabase
        .from('conversations')
        .update(patch)
        .eq('id', body.id)
        .eq('user_id', user.id)
        .select('*')
        .maybeSingle();
      if (error) throw error;
      if (!data) return json(res, 404, { error: 'Conversation not found' });
      return json(res, 200, data);
    }

    if (req.method === 'DELETE') {
      const body = req.body || {};
      const id = body.id || (req.query && req.query.id);
      if (!id) return json(res, 400, { error: 'id is required' });
      const { error } = await supabase.from('conversations').delete().eq('id', id).eq('user_id', user.id);
      if (error) throw error;
      return json(res, 200, { ok: true });
    }

    return json(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    console.error('conversations error:', err.message);
    return json(res, 500, { error: err.message });
  }
}
