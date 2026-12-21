import type { SubjectItem } from '../types';

export interface DetectedQuestionMetadata {
  subject: string;
  matchedSubjectId?: string;
  topic: string;
  article: string;
  banca: string;
  year: string;
}

const SUBJECT_RULES: Array<{ subject: string; keywords: string[] }> = [
  {
    subject: 'Normas da Corregedoria Geral da Justiça',
    keywords: ['nscgj', 'corregedoria geral', 'juiz corregedor permanente', 'correição', 'conclusão dos autos', 'ofícios de justiça'],
  },
  {
    subject: 'Direito Processual Penal',
    keywords: ['código de processo penal', 'cpp', 'citação', 'intimação', 'carta rogatória', 'denúncia', 'absolvição sumária', 'impedimento', 'suspeição'],
  },
  {
    subject: 'Direito Processual Civil',
    keywords: ['código de processo civil', 'cpc', 'tutela cautelar', 'embargos de declaração', 'juizado especial', 'assistente técnico'],
  },
  {
    subject: 'Direito Penal',
    keywords: ['código penal', 'cp', 'falsidade ideológica', 'petrechos de falsificação', 'documento falso', 'falsa identidade', 'denunciação caluniosa', 'certames'],
  },
  {
    subject: 'Direito Constitucional',
    keywords: ['constituição federal', 'cf/88', 'fiança', 'inafiançável', 'escuta telefônica', 'inviolável', 'direitos e garantias'],
  },
  {
    subject: 'Direito Administrativo',
    keywords: ['10.261', 'estatuto dos funcionários públicos', 'reintegração', 'aposentadoria', 'improbidade', '8.429', 'processo administrativo'],
  },
  {
    subject: 'Raciocínio Lógico',
    keywords: ['negação lógica', 'se a questão', 'então', 'equivalente', 'proposição', 'diagrama', 'sequência'],
  },
  {
    subject: 'Matemática',
    keywords: ['porcentagem', 'juros', 'média aritmética', 'área', 'trilhão', 'bilhão', 'razão'],
  },
  {
    subject: 'Informática',
    keywords: ['windows', 'word', 'excel', 'área de transferência', 'url', 'spam', 'teams'],
  },
  {
    subject: 'Língua Portuguesa',
    keywords: ['norma-padrão', 'concordância', 'crase', 'pronome', 'pontuação', 'oração', 'texto'],
  },
];

const BANCAS = ['VUNESP', 'FCC', 'FGV', 'CEBRASPE', 'CESPE', 'Vunesp'];

export function detectQuestionMetadata(params: {
  statement: string;
  lawText?: string;
  explanation?: string;
  subjects?: SubjectItem[];
}): DetectedQuestionMetadata {
  const combined = `${params.statement}\n${params.lawText ?? ''}\n${params.explanation ?? ''}`;
  const lower = combined.toLowerCase();

  // 1. Detectar banca
  let banca = '';
  for (const b of BANCAS) {
    if (new RegExp(`\\b${b}\\b`, 'i').test(combined)) {
      banca = b.toUpperCase();
      break;
    }
  }

  // 2. Detectar ano (4 dígitos entre 1990 e 2035)
  const yearMatch = combined.match(/\b(199\d|20[0-3]\d)\b/);
  const year = yearMatch ? yearMatch[1] : '';

  // 3. Detectar artigo / dispositivo
  const artMatches = combined.match(/\b(?:Art\.?|artigo)\s*\d+[ºo°]?(?:-[A-Z])?(?:\s*(?:,|e|c\/c|§)\s*(?:Art\.?|artigo|\d+[ºo°]?|parágrafo\s+único|inciso\s+[IVXLCDM]+))*/gi);
  const article = artMatches && artMatches.length > 0 ? artMatches[0].trim() : 'Não identificado';

  // 4. Detectar matéria
  let subject = 'Geral';
  let bestScore = 0;
  for (const rule of SUBJECT_RULES) {
    let score = 0;
    for (const kw of rule.keywords) {
      if (lower.includes(kw)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      subject = rule.subject;
    }
  }

  // Tenta casar com alguma matéria cadastrada em SubjectItem[]
  const matchedSubject = params.subjects?.find((s) =>
    s.name.toLowerCase().includes(subject.toLowerCase()) ||
    subject.toLowerCase().includes(s.name.toLowerCase())
  );
  if (matchedSubject) {
    subject = matchedSubject.name;
  }

  // 5. Detectar tópico (usa trecho entre colchetes se existir ou o próprio artigo/assunto-chave)
  const bracketMatch = params.statement.match(/\[([^\]]+)\]/);
  let topic = 'Conteúdo Programático';
  if (bracketMatch) {
    const parts = bracketMatch[1].split(' - ');
    topic = parts.length > 1 ? parts.slice(1).join(' - ').trim() : bracketMatch[1].trim();
  } else if (article !== 'Não identificado') {
    topic = `Dispositivo: ${article}`;
  }

  return {
    subject,
    matchedSubjectId: matchedSubject?.id,
    topic,
    article,
    banca: banca || 'Não informada',
    year: year || 'Não informado',
  };
}
