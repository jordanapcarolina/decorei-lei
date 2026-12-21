export interface DetectedQuestionMeta {
  article: string;
  subtheme: string;
}

export function detectArticleAndSubtheme(
  statement: string,
  subject?: string
): DetectedQuestionMeta {
  const text = String(statement ?? '').trim();
  const lower = text.toLowerCase();

  let article = '';
  const artMatch = text.match(
    /\b(?:art\.?|artigo)\s*\d+[º°a-zA-Z]*(?:\s*,\s*(?:§\s*\d+[º°]?|parágrafo\s+único|inciso\s+[ivxlcdm]+))?/i
  );
  if (artMatch) {
    article = artMatch[0].replace(/\s+/g, ' ').trim().replace(/^(?:artigo|art\.?)\b/i, 'Art.');
  }

  let subtheme = '';
  if (lower.includes('direito') || lower.includes('constitui')) subtheme = 'Direitos e Garantias';
  else if (lower.includes('crime') || lower.includes('pena')) subtheme = 'Direito Penal';
  else if (lower.includes('processo')) subtheme = 'Processo e Procedimento';
  else if (text.length > 0) subtheme = subject && subject.trim() ? subject.trim() : 'Tema Geral';

  if (!article && !subtheme && text.length > 0) {
    subtheme = 'Tema Geral';
  }

  return { article, subtheme };
}
