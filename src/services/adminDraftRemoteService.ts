import { supabase } from './supabaseClient';
import type { BatchDraft } from './batchDraftService';

const BUCKET = 'adm12-private-drafts';

type RemoteDraft = {
  draft_id: string;
  title: string;
  revision: number;
  payload: Omit<BatchDraft,'sourcePdf'>;
  pdf_path: string | null;
  archived: boolean;
  updated_at: string;
};

type DraftBinding = {
  id: string;
  revision: number;
  fileName: string;
};

const bindings = new Map<string,DraftBinding>();

async function verify(userId: string) {
  const { data,error } = await supabase.auth.getUser();

  if (error || data.user?.id !== userId) {
    throw new Error('Conta administrativa alterada.');
  }

  const result = await supabase.rpc('decorei_adm11_is_admin');

  if (result.error || result.data !== true) {
    throw new Error(
      result.error?.message || 'Acesso administrativo negado.'
    );
  }
}

function bindingKey(userId: string) {
  return 'decorei:adm12:binding:' + userId;
}

function getBinding(userId: string): DraftBinding | null {
  if (bindings.has(userId)) {
    return bindings.get(userId)!;
  }

  try {
    const value = JSON.parse(
      localStorage.getItem(bindingKey(userId)) || 'null'
    );

    if (
      value &&
      typeof value.id === 'string' &&
      Number.isSafeInteger(value.revision) &&
      typeof value.fileName === 'string'
    ) {
      return value;
    }
  } catch {
    // Invalid metadata is never trusted.
  }

  return null;
}

function setBinding(userId: string,value: DraftBinding) {
  bindings.set(userId,value);

  localStorage.setItem(
    bindingKey(userId),
    JSON.stringify(value)
  );
}

function emitStatus(message: string) {
  window.dispatchEvent(
    new CustomEvent('decorei:adm12-status',{
      detail: message
    })
  );
}

async function digest(blob: Blob) {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    await blob.arrayBuffer()
  );

  return Array.from(new Uint8Array(hash))
    .map(value => value.toString(16).padStart(2,'0'))
    .join('');
}

async function uploadPdf(userId: string,blob: Blob) {
  if (blob.size > 52428800) {
    throw new Error('PDF excede o limite de 50 MB.');
  }

  const hash = await digest(blob);
  const path = userId + '/pdf/' + hash + '.pdf';

  const existingFile = await supabase.storage
    .from(BUCKET)
    .list(userId + '/pdf',{
      search:hash + '.pdf',
      limit:10
    });

  if (existingFile.error) {
    throw new Error(existingFile.error.message);
  }

  if (existingFile.data?.some(
    item => item.name === hash + '.pdf'
  )) {
    return path;
  }

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path,blob,{
      upsert:false,
      contentType:'application/pdf'
    });

  if (error) {
    const existing = await supabase.storage
      .from(BUCKET)
      .download(path);

    if (existing.error || !existing.data) {
      throw new Error(error.message);
    }

    if (await digest(existing.data) !== hash) {
      throw new Error('Integridade do arquivo remoto invalida.');
    }
  }

  return path;
}

export async function listRemoteImportDrafts(userId: string) {
  await verify(userId);

  const { data,error } = await supabase
    .from('adm12_import_drafts')
    .select('*')
    .eq('user_id',userId)
    .eq('archived',false)
    .order('updated_at',{ascending:false})
    .limit(100);

  if (error) throw new Error(error.message);

  return (data || []) as RemoteDraft[];
}

export async function pushRemoteImportDraft(draft: BatchDraft) {
  await verify(draft.userId);

  let binding = getBinding(draft.userId);

  if (!binding || binding.fileName !== draft.fileName) {
    binding = {
      id:crypto.randomUUID(),
      revision:0,
      fileName:draft.fileName
    };

    setBinding(draft.userId,binding);
  }

  const { sourcePdf,...payload } = draft;

  const pdfPath = sourcePdf
    ? await uploadPdf(draft.userId,sourcePdf)
    : null;

  const { data,error } = await supabase.rpc(
    'decorei_adm12_save_draft',
    {
      p_draft_id:binding.id,
      p_title:draft.fileName || 'Importacao sem titulo',
      p_payload:payload,
      p_pdf_path:pdfPath,
      p_expected_revision:binding.revision
    }
  );

  if (error) {
    if (error.message.includes('ADM12_CONFLICT')) {
      emitStatus(
        'Conflito entre dispositivos. Rascunho local preservado.'
      );
    }

    throw new Error(error.message);
  }

  const revision = Number(data?.revision);

  if (!Number.isSafeInteger(revision) || revision < 1) {
    throw new Error('Revisao remota invalida.');
  }

  setBinding(draft.userId,{
    ...binding,
    revision
  });

  emitStatus('Rascunho sincronizado. Revisao ' + revision);
}

export async function pullRemoteImportDraft(
  userId: string,
  draftId: string
): Promise<BatchDraft> {
  await verify(userId);

  const { data,error } = await supabase
    .from('adm12_import_drafts')
    .select('*')
    .eq('user_id',userId)
    .eq('draft_id',draftId)
    .eq('archived',false)
    .single();

  if (error || !data) {
    throw new Error(
      error?.message || 'Rascunho remoto indisponivel.'
    );
  }

  const row = data as RemoteDraft;

  if (
    row.payload.userId !== userId ||
    row.payload.version !== 1 ||
    !Array.isArray(row.payload.queue) ||
    !row.payload.queue.length
  ) {
    throw new Error('Rascunho remoto incompatível.');
  }

  let sourcePdf: Blob | null = null;

  if (row.pdf_path) {
    const result = await supabase.storage
      .from(BUCKET)
      .download(row.pdf_path);

    if (result.error || !result.data) {
      throw new Error(
        result.error?.message || 'PDF indisponivel.'
      );
    }

    sourcePdf = result.data;
  }

  setBinding(userId,{
    id:row.draft_id,
    revision:row.revision,
    fileName:row.payload.fileName
  });

  return {
    ...row.payload,
    sourcePdf
  };
}

export async function archiveRemoteImportDraft(userId: string) {
  const binding = getBinding(userId);

  if (!binding) return;

  await verify(userId);

  const { error } = await supabase.rpc(
    'decorei_adm12_archive_draft',
    {
      p_draft_id:binding.id,
      p_expected_revision:binding.revision
    }
  );

  if (error) throw new Error(error.message);

  bindings.delete(userId);
  localStorage.removeItem(bindingKey(userId));

  emitStatus('Rascunho remoto arquivado.');
}

export function detachRemoteImportDraft(userId: string) {
  bindings.delete(userId);
  localStorage.removeItem(bindingKey(userId));
}

export async function listDeletedQuestions(userId: string) {
  await verify(userId);

  const { data,error } = await supabase
    .from('adm11_question_versions')
    .select('id,question_id,previous_data,changed_at')
    .eq('operation','DELETE')
    .order('id',{ascending:false})
    .limit(100);

  if (error) throw new Error(error.message);

  return data || [];
}

export async function restoreDeletedQuestion(
  userId: string,
  versionId: number
) {
  await verify(userId);

  const { data,error } = await supabase.rpc(
    'decorei_adm12_restore_deleted',
    {p_version_id:versionId}
  );

  if (error) throw new Error(error.message);

  return data;
}

export async function checkAdm12Health(userId: string) {
  await verify(userId);

  const { data,error } = await supabase.rpc(
    'decorei_adm12_health'
  );

  if (error) throw new Error(error.message);

  return data;
}

export async function archiveSelectedRemoteDraft(
  userId: string,
  draftId: string,
  revision: number
) {
  await verify(userId);

  const {error} = await supabase.rpc(
    'decorei_adm12_archive_draft',
    {
      p_draft_id:draftId,
      p_expected_revision:revision
    }
  );

  if (error) throw new Error(error.message);

  emitStatus('Rascunho remoto arquivado.');
}
