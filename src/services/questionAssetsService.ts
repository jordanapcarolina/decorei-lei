import { supabase } from './supabaseClient';

// QUESTION_ASSETS_SERVICE_V1
const BUCKET = 'question-assets';
const MAX_FILE_SIZE = 20 * 1024 * 1024;

const ALLOWED_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

export interface QuestionAssetUpload {
  path: string;
  contentType: string;
  size: number;
}

export async function uploadQuestionAsset(
  file: Blob,
  documentId: string
): Promise<QuestionAssetUpload> {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(documentId)) {
    throw new Error('Identificador de documento invalido.');
  }

  const extension = ALLOWED_TYPES[file.type];

  if (!extension) {
    throw new Error('Formato de arquivo nao permitido.');
  }

  if (file.size === 0 || file.size > MAX_FILE_SIZE) {
    throw new Error('Arquivo vazio ou superior a 20 MB.');
  }

  // QUESTION_ASSETS_CONSOLIDATED_V1
  const { data: auth, error: authError } =
    await supabase.auth.getUser();

  if (authError || !auth.user) {
    throw new Error('Sessao de usuario indisponivel.');
  }

  const path =
    documentId + '/' +
    crypto.randomUUID() + '.' + extension;

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, {
      contentType: file.type,
      upsert: false,
    });

  if (error) {
    throw new Error('Falha no envio: ' + error.message);
  }

  return {
    path,
    contentType: file.type,
    size: file.size,
  };
}

export async function getQuestionAssetUrl(
  path: string
): Promise<string> {
  if (!path.trim()) {
    throw new Error('Caminho de arquivo invalido.');
  }

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, 600);

  if (error || !data?.signedUrl) {
    throw new Error(
      'Falha ao abrir elemento visual: ' +
      (error?.message ?? 'URL indisponivel')
    );
  }

  return data.signedUrl;
}

// EXP04_HISTORICAL_ASSETS_V1

export async function preserveHistoricalQuestionAsset(
  sourcePath: string,
  sessionId: string
): Promise<string> {

  if (!sourcePath.trim()) {
    throw new Error('Imagem sem caminho de armazenamento.');
  }

  if (!/^[a-zA-Z0-9_-]+$/.test(sessionId)) {
    throw new Error('Identificador de sessao invalido.');
  }

  const { data: auth, error: authError } =
    await supabase.auth.getUser();

  if (authError || !auth.user) {
    throw new Error('Usuario nao autenticado.');
  }

  const bucket = supabase.storage.from('question-assets');

  const filename = sourcePath.split('/').pop() || 'asset';

  const destination = [
    'history',
    auth.user.id,
    sessionId,
    crypto.randomUUID() + '-' + filename
  ].join('/');

  const { error } = await bucket.copy(
    sourcePath,
    destination
  );

  if (error) {
    throw new Error(
      'Falha ao preservar imagem historica: ' +
      error.message
    );
  }

  return destination;
}
