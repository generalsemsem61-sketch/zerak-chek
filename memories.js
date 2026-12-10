// User-controlled memory. Nothing is stored unless the user asks for it.
import { cors, json, getUser, clampText } from '../server/helpers.js';
import supabase from './db-client.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  const user = await getUser(req);
  if (!user) return json(res, 401, { error: 'Sign in to sync memory across devices.' });

  try {
    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('memories').select('*').eq('user_id', user.id).order('created_at', { ascending: true }).limit(100);
      if (error) throw error;
      return json(res, 200, data || []);
    }

    if (req.method === 'POST') {
      const body = req.body || {};
      const content = clampText(body.content, 240).trim();
      if (!content) return json(res, 400, { error: 'content is required' });
      const { count } = await supabase
        .from('memories').select('id', { count: 'exact', head: true }).eq('user_id', user.id);
      if ((count || 0) >= 50) return json(res, 400, { error: 'Memory is full (50 items). Delete something first.' });
      const { data, error } = await supabase
        .from('memories')
        .insert({ user_id: user.id, content, source: body.source === 'auto' ? 'auto' : 'manual', enabled: true })
        .select('*').single();
      if (error) throw error;
      return json(res, 201, data);
    }

    if (req.method === 'PATCH') {
      const body = req.body || {};
      if (!body.id) return json(res, 400, { error: 'id is required' });
      const patch = {};
      if (typeof body.content === 'string') patch.content = clampText(body.content, 240).trim();
      if (typeof body.enabled === 'boolean') patch.enabled = body.enabled;
      const { data, error } = await supabase
        .from('memories').update(patch).eq('id', body.id).eq('user_id', user.id).select('*').maybeSingle();
      if (error) throw error;
      if (!data) return json(res, 404, { error: 'Memory not found' });
      return json(res, 200, data);
    }

    if (req.method === 'DELETE') {
      const body = req.body || {};
      if (body.all) {
        const { error } = await supabase.from('memories').delete().eq('user_id', user.id);
        if (error) throw error;
        return json(res, 200, { ok: true });
      }
      if (!body.id) return json(res, 400, { error: 'id is required' });
      const { error } = await supabase.from('memories').delete().eq('id', body.id).eq('user_id', user.id);
      if (error) throw error;
      return json(res, 200, { ok: true });
    }

    return json(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    console.error('memories error:', err.message);
    return json(res, 500, { error: err.message });
  }
}
