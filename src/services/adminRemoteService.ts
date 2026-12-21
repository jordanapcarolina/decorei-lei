import { supabase } from './supabaseClient';
import type { Question } from '../types';

export type AdminRemoteState = {
  revision: number;
  payload: unknown;
  updated_at: string;
};

export type AdminQuestionVersion = {
  id: number;
  question_id: string;
  operation: string;
  previous_data: Question | null;
  new_data: Question | null;
  changed_at: string;
};

async function requireAdmin(userId: string) {
  const { data, error } = await supabase.auth.getUser();

  if (error || data.user?.id !== userId) {
    throw new Error('Conta administrativa alterada.');
  }

  const result = await supabase.rpc('decorei_adm11_is_admin');

  if (result.error) throw new Error(result.error.message);
  if (result.data !== true) throw new Error('Acesso administrativo negado.');
}

export async function loadAdminRemoteState(userId: string) {
  await requireAdmin(userId);

  const { data, error } = await supabase
    .from('adm11_remote_state')
    .select('revision,payload,updated_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new Error(error.message);

  return data as AdminRemoteState | null;
}

export async function saveAdminRemoteState(
  userId: string,
  payload: unknown,
  revision: number
) {
  await requireAdmin(userId);

  const { data, error } = await supabase.rpc(
    'decorei_adm11_save_state',
    {
      p_payload: payload,
      p_expected_revision: revision
    }
  );

  if (error) throw new Error(error.message);

  const next = Number(data?.revision);

  if (!Number.isSafeInteger(next) || next < 1) {
    throw new Error('Revisao remota invalida.');
  }

  return next;
}

export async function adminBulkClassify(
  userId: string,
  ids: string[],
  values: { subject: string; topic: string; subtopic: string }
) {
  await requireAdmin(userId);

  const { data, error } = await supabase.rpc(
    'decorei_adm11_bulk_classify',
    {
      p_ids: [...new Set(ids)],
      p_subject: values.subject,
      p_topic: values.topic,
      p_subtopic: values.subtopic
    }
  );

  if (error) throw new Error(error.message);

  return (data || []) as Question[];
}

export async function loadAdminQuestionVersions(
  userId: string,
  questionId: string
) {
  await requireAdmin(userId);

  const { data, error } = await supabase
    .from('adm11_question_versions')
    .select('*')
    .eq('question_id', questionId)
    .order('id', { ascending: false })
    .limit(100);

  if (error) throw new Error(error.message);

  return (data || []) as AdminQuestionVersion[];
}

export async function restoreAdminQuestionVersion(
  userId: string,
  versionId: number,
  questionId: string
) {
  await requireAdmin(userId);

  const { data: current, error: readError } = await supabase
    .from('questions')
    .select('*')
    .eq('id', questionId)
    .single();

  if (readError || !current) {
    throw new Error(readError?.message || 'Questao indisponivel.');
  }

  const { data, error } = await supabase.rpc(
    'decorei_adm11_restore_question',
    {
      p_version_id: versionId,
      p_expected_current: current
    }
  );

  if (error) throw new Error(error.message);

  return data as Question;
}

export async function checkAdminHealth(userId: string) {
  await requireAdmin(userId);

  const { data, error } = await supabase.rpc(
    'decorei_adm11_health'
  );

  if (error) throw new Error(error.message);

  return data;
}

// Comparacao deterministica sem IA

function tokens(value: string) {
  return new Set(
    value.normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .split(/\s+/)
      .filter(word => word.length > 1)
  );
}

export function findSimilarQuestions(
  reference: Question,
  bank: Question[],
  threshold = 0.8
) {
  const original = tokens(
    reference.prompt || reference.full_text || ''
  );

  if (original.size < 5) return [];

  return bank
    .filter(q => q.id !== reference.id)
    .map(question => {
      const candidate = tokens(
        question.prompt || question.full_text || ''
      );

      let intersection = 0;

      original.forEach(word => {
        if (candidate.has(word)) intersection++;
      });

      const union =
        original.size + candidate.size - intersection;

      return {
        question,
        similarity: union ? intersection / union : 0
      };
    })
    .filter(item => item.similarity >= threshold)
    .sort((a,b) => b.similarity - a.similarity)
    .slice(0,50);
}