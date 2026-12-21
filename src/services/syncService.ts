import { isSupabaseConfigured, supabase } from './supabaseClient';
import type { AttemptLogItem, QuestionProgress, UserProfile } from '../types';

export interface UserSyncPayload {
  progressMap?: Record<string, QuestionProgress>;
  profile?: Partial<UserProfile> | null;
  lastSyncedAt?: string;
  [key: string]: unknown;
}

export async function loadUserSyncState(
  userId: string
): Promise<{ payload: UserSyncPayload | null; error: string | null }> {
  if (!isSupabaseConfigured || !userId) {
    return { payload: null, error: 'Supabase nÃ£o configurado ou usuÃ¡rio nÃ£o autenticado.' };
  }

  const { data, error } = await supabase
    .from('user_sync_state')
    .select('payload, updated_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    return { payload: null, error: error.message };
  }

  return {
    payload: (data?.payload as UserSyncPayload | undefined) ?? null,
    error: null,
  };
}

export async function saveUserSyncState(
  userId: string,
  payload: UserSyncPayload
): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured || !userId) {
    return { ok: false, error: 'Supabase nÃ£o configurado ou usuÃ¡rio nÃ£o autenticado.' };
  }

  const nextPayload: UserSyncPayload = {
    ...payload,
    lastSyncedAt: new Date().toISOString(),
  };

  const { error } = await supabase
    .from('user_sync_state')
    .upsert(
      {
        user_id: userId,
        payload: nextPayload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true, error: null };
}

export async function upsertQuestionProgress(
  userId: string,
  progress: QuestionProgress
): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured || !userId) {
    return { ok: false, error: 'Supabase nÃ£o configurado ou usuÃ¡rio nÃ£o autenticado.' };
  }

  const { error } = await supabase
    .from('question_progress')
    .upsert(
      {
        ...progress,
        user_id: userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,question_id' }
    );

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true, error: null };
}

export async function insertAttemptLog(
  userId: string,
  attempt: Omit<AttemptLogItem, 'id' | 'created_at'>,
  attemptKey: string
): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured || !userId) {
    return { ok: false, error: 'Supabase não configurado ou usuário não autenticado.' };
  }

  if (!attemptKey) {
    return { ok: false, error: 'Chave de identificação da tentativa ausente.' };
  }

  const { error } = await supabase
    .from('attempt_logs')
    .upsert(
      {
        user_id: userId,
        attempt_key: attemptKey,
        question_id: attempt.question_id,
        article: attempt.article ?? null,
        is_correct: attempt.is_correct,
        response_seconds: attempt.response_seconds,
      },
      {
        onConflict: 'user_id,attempt_key',
        ignoreDuplicates: true,
      }
    );

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true, error: null };
}
export interface QuestionTimeLogInput {
  session_id: string;
  question_id: string;
  session_mode: 'study' | 'review' | 'simulado';
  elapsed_seconds: number;
  was_answered: boolean;
}

export async function saveQuestionTimeLogs(
  userId: string,
  logs: QuestionTimeLogInput[]
): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured || !userId) {
    return { ok: false, error: 'Supabase não configurado ou usuário não autenticado.' };
  }

  if (logs.length === 0) {
    return { ok: true, error: null };
  }

  const rows = logs.map((log) => ({
    user_id: userId,
    session_id: log.session_id,
    question_id: log.question_id,
    session_mode: log.session_mode,
    elapsed_seconds: Math.max(0, Math.round(log.elapsed_seconds)),
    was_answered: log.was_answered,
  }));

  const { error } = await supabase
    .from('question_time_logs')
    .upsert(rows, {
      onConflict: 'user_id,session_id,question_id',
    });

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true, error: null };
}

export interface StudySessionAttemptInput {
  session_mode: 'study' | 'review' | 'simulado';
  question_id: string;
  attempt_key: string;
  article: string | null;
  is_correct: boolean;
  answered_at: number;
  response_seconds: number;
}

export async function saveStudySession(
  userId: string,
  attempts: StudySessionAttemptInput[]
): Promise<{
  ok: boolean;
  error: string | null;
  saved: number;
  duplicates: number;
  progressMap: Record<string, QuestionProgress> | null;
}> {
  const failure = (message: string) => ({
    ok: false,
    error: message,
    saved: 0,
    duplicates: 0,
    progressMap: null,
  });

  if (!isSupabaseConfigured || !userId) {
    return failure('Usuario nao autenticado ou Supabase indisponivel.');
  }

  const { data: authData, error: authError } =
    await supabase.auth.getUser();

  if (authError || authData.user?.id !== userId) {
    return failure('Nao foi possivel validar o usuario da sessao.');
  }

  const { data, error } = await supabase.rpc(
    'save_study_session_v2',
    { p_attempts: attempts }
  );

  if (error) {
    return failure(error.message);
  }

  if (
    !data ||
    data.ok !== true ||
    typeof data.saved !== 'number' ||
    typeof data.duplicates !== 'number' ||
    !data.progressMap ||
    typeof data.progressMap !== 'object'
  ) {
    return failure('Resposta inesperada da gravacao transacional.');
  }

  return {
    ok: true,
    error: null,
    saved: data.saved,
    duplicates: data.duplicates,
    progressMap: data.progressMap as Record<string, QuestionProgress>,
  };
}