import { supabase } from './supabaseClient';

const BUCKET = 'law-pdfs';
const MAX_FILE_SIZE = 20 * 1024 * 1024;

export interface LawPdfUpload {
  path: string;
  fileName: string;
}

function sanitizeFileName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_');
}

export async function uploadLawPdf(file: File): Promise<LawPdfUpload> {
  if (
    file.type !== 'application/pdf' &&
    !file.name.toLowerCase().endsWith('.pdf')
  ) {
    throw new Error('Selecione um arquivo PDF válido.');
  }

  if (file.size > MAX_FILE_SIZE) {
    throw new Error('O PDF ultrapassa o limite de 20 MB.');
  }

  const safeName = sanitizeFileName(file.name);
  const path = crypto.randomUUID() + '-' + safeName;

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, {
      contentType: 'application/pdf',
      upsert: false,
    });

  if (error) {
    throw new Error('Falha no envio do PDF: ' + error.message);
  }

  return { path, fileName: file.name };
}

export async function getLawPdfUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, 600);

  if (error || !data?.signedUrl) {
    throw new Error(
      'Não foi possível abrir o PDF: ' +
      (error?.message ?? 'URL indisponível')
    );
  }

  return data.signedUrl;
}

export async function deleteLawPdf(path: string): Promise<void> {
  const { error } = await supabase.storage
    .from(BUCKET)
    .remove([path]);

  if (error) {
    throw new Error('Falha ao excluir PDF: ' + error.message);
  }
}
