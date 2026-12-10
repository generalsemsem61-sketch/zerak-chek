// Messages CRUD - always scoped to a conversation owned by the caller.
import { cors, json, getUser, clampText } from '../server/helpers.js';
import supabase from './db-client.js';

async function ownsConversation(userId, conversationId) {
  const { data } = await supabase
    .from('conversations')
    .select('id')
    .eq('id', conversationId)
    .eq('user_id', userId)
    .maybeSingle();
  return !!data;
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  const user = await getUser(req);
  if (!user) return json(res, 401, { error: 'Sign in to save messages.' });

  try {
    if (req.method === 'GET') {
      const conversationId = req.query && req.query.conversationId;
      if (!conversationId) return json(res, 400, { error: 'conversationId is required' });
      if (!(await ownsConversation(user.id, conversationId))) return json(res, 404, { error: 'Conversation not found' });
      const { data, error } = await supabase
        .from('messages')
        .select('id,conversation_id,role,content,model,status,meta,created_at')
        .eq('conversation_id', conversationId)
        .eq('user_id', user.id)
        .order('created_at', { ascending: true })
        .limit(500);
      if (error) throw error;
      return json(res, 200, data || []);
    }

    if (req.method === 'POST') {
      const body = req.body || {};
      const conversationId = body.conversationId;
      if (!conversationId) return json(res, 400, { error: 'conversationId is required' });
      if (!(await ownsConversation(user.id, conversationId))) return json(res, 404, { error: 'Conversation not found' });
      const incoming = Array.isArray(body.messages) ? body.messages : [];
      if (!incoming.length) return json(res, 400, { error: 'messages array is required' });
      const rows = incoming.slice(0, 20).map((m) => {
        const row = {
          conversation_id: conversationId,
          user_id: user.id,
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: clampText(m.content, 60000),
          model: m.model ? clampText(m.model, 80) : null,
          status: m.status === 'partial' || m.status === 'error' ? m.status : 'complete',
          meta: m.meta && typeof m.meta === 'object' ? m.meta : {},
        };
        // Keep the client-generated id so later updates (PATCH) address the same row.
        if (typeof m.id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(m.id)) {
          row.id = m.id;
        }
        return row;
      });
      const { data, error } = await supabase.from('messages').insert(rows).select('*');
      if (error) throw error;
      const patch = { updated_at: new Date().toISOString() };
      if (typeof body.title === 'string' && body.title.trim()) patch.title = clampText(body.title, 120);
      await supabase.from('conversations').update(patch).eq('id', conversationId).eq('user_id', user.id);
      return json(res, 201, data || []);
    }

    if (req.method === 'PATCH') {
      const body = req.body || {};
      if (!body.id) return json(res, 400, { error: 'id is required' });
      const patch = {};
      if (typeof body.content === 'string') patch.content = clampText(body.content, 60000);
      if (['complete', 'partial', 'error'].includes(body.status)) patch.status = body.status;
      if (body.meta && typeof body.meta === 'object') patch.meta = body.meta;
      const { data, error } = await supabase
        .from('messages').update(patch).eq('id', body.id).eq('user_id', user.id).select('*').maybeSingle();
      if (error) throw error;
      if (!data) return json(res, 404, { error: 'Message not found' });
      return json(res, 200, data);
    }

    if (req.method === 'DELETE') {
      const body = req.body || {};
      if (body.id) {
        const { error } = await supabase.from('messages').delete().eq('id', body.id).eq('user_id', user.id);
        if (error) throw error;
        return json(res, 200, { ok: true });
      }
      if (body.conversationId) {
        if (!(await ownsConversation(user.id, body.conversationId))) return json(res, 404, { error: 'Conversation not found' });
        const { error } = await supabase
          .from('messages').delete().eq('conversation_id', body.conversationId).eq('user_id', user.id);
        if (error) throw error;
        return json(res, 200, { ok: true });
      }
      return json(res, 400, { error: 'id or conversationId is required' });
    }

    return json(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    console.error('messages error:', err.message);
    return json(res, 500, { error: err.message });
  }
}
