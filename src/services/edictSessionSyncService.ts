import { supabase } from './supabaseClient';

export async function syncEdictSessions(
  userId: string,
  sessionIds: string[]
): Promise<void> {
  const { data: auth, error: authError } =
    await supabase.auth.getSession();

  if (authError || auth.session?.user.id !== userId) {
    throw new Error('Sessao de autenticacao alterada.');
  }

  const edictIds: string[] = [];
  const pageSize = 500;

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('study_edicts')
      .select('id')
      .eq('user_id', userId)
      .order('id')
      .range(offset, offset + pageSize - 1);

    if (error) throw new Error(error.message);

    for (const row of data || []) {
      edictIds.push(String(row.id));
    }

    if (!data || data.length < pageSize) break;
  }

  for (const sessionId of new Set(sessionIds)) {
    for (const edictId of edictIds) {
      const { data: current } =
        await supabase.auth.getSession();

      if (current.session?.user.id !== userId) {
        throw new Error('Usuario alterado durante sincronizacao.');
      }

      const { data, error } = await supabase.rpc(
        'decorei_sync_edict_session_v1',
        {
          p_edict_id: edictId,
          p_session_id: sessionId
        }
      );

      if (error) {
        throw new Error(error.message);
      }

      if (!data || data.ok !== true) {
        throw new Error('Integracao do edital nao confirmada.');
      }
    }
  }
}