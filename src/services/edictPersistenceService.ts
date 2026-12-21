// EDT_PERSISTENCE_V1
import { supabase } from './supabaseClient';

export interface RemoteEdictSummary {
  id: string;
  title: string;
  updated_at: string;
}

type Activity = 'theory' | 'questions' | 'review' | 'law';

interface RemoteTopic {
  id: string;
  subject: string;
  title: string;
  done: boolean;
  parentId?: string;
  activities?: Partial<Record<Activity, boolean>>;
}

interface RemoteDocument {
  name: string;
  source: string;
  raw: string;
  remoteId: string;
  remoteRevision: number;
  institution?: string;
  examBoard?: string;
  positionName?: string;
  examDate?: string;
  publicationDate?: string;
  sourceUrl?: string;
  topics: RemoteTopic[];
}

export async function listEdicts(
  userId: string
): Promise<RemoteEdictSummary[]> {
  const { data, error } = await supabase
    .from('study_edicts')
    .select('id,title,updated_at')
    .eq('user_id', userId)
    .neq('status', 'archived')
    .order('updated_at', { ascending: false })
    .limit(100);

  if (error) throw new Error(error.message);

  return data || [];
}

export async function saveRemoteEdict(
  id: string,
  revision: number,
  document: unknown
): Promise<{ revision: number }> {
  const { data, error } = await supabase.rpc(
    'decorei_save_edict_v1',
    {
      p_id: id,
      p_expected_revision: revision,
      p_document: document
    }
  );

  if (error) throw new Error(error.message);

  if (!data ||
      data.saved !== true ||
      data.id !== id ||
      !Number.isSafeInteger(data.revision)) {
    throw new Error('Resposta de salvamento inválida.');
  }

  return { revision: data.revision };
}

export async function loadEdict(
  userId: string,
  id: string
): Promise<RemoteDocument> {
  const { data: header, error: headerError } =
    await supabase
      .from('study_edicts')
      .select('*')
      .eq('user_id', userId)
      .eq('id', id)
      .single();

  if (headerError) {
    throw new Error(headerError.message);
  }

  const revision = Number(
    header.metadata?.app_revision || 0
  );

  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw new Error('Versão remota inválida.');
  }

  const topics: RemoteTopic[] = [];
  const pageSize = 500;

  for (let offset = 0; offset <= 10000; offset += pageSize) {
    const { data, error } = await supabase
      .from('study_edict_topics')
      .select('id,title,subject_name,parent_id,metadata,study_edict_progress(status)')
      .eq('user_id', userId)
      .eq('edict_id', id)
      .order('position')
      .order('id')
      .range(offset, offset + pageSize - 1);

    if (error) throw new Error(error.message);

    for (const row of data || []) {
      const progress = Array.isArray(row.study_edict_progress)
        ? row.study_edict_progress[0]
        : row.study_edict_progress;

      topics.push({
        id: row.id,
        title: row.title,
        subject: row.subject_name || 'A classificar',
        parentId: row.parent_id || undefined,
        done: progress?.status === 'studied',
        activities: row.metadata?.manual_activities || {}
      });
    }

    if ((data || []).length < pageSize) break;
  }

  if (topics.length > 10000) {
    throw new Error('Limite de tópicos excedido.');
  }

  const { data: latest, error: latestError } =
    await supabase
      .from('study_edicts')
      .select('metadata')
      .eq('user_id', userId)
      .eq('id', id)
      .single();

  if (latestError) {
    throw new Error(latestError.message);
  }

  if (Number(latest.metadata?.app_revision || 0) !== revision) {
    throw new Error(
      'O edital mudou durante a leitura. Abra novamente.'
    );
  }

  return {
    remoteId: id,
    remoteRevision: revision,
    name: header.title,
    source: header.original_filename || '',
    raw: header.original_text || '',
    institution: header.institution || '',
    examBoard: header.exam_board || '',
    positionName: header.position_name || '',
    examDate: header.exam_date || '',
    publicationDate: header.publication_date || '',
    sourceUrl: header.source_url || '',
    topics
  };
}