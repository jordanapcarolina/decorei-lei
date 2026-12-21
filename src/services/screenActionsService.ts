import { classifyLawDevices } from './lawDeviceAiService';
import { extractLawDevices } from './lawDeviceService';
import { isSupabaseConfigured, supabase } from './supabaseClient';
import type {
  AttemptLogItem,
  LawArticleItem,
  Question,
  QuestionProgress,
  SubjectItem,
} from '../types';

export interface StudyFilterCriteria {
  subject?: string;
  topic?: string;
  banca?: string;
  article?: string;
  difficulty?: string;
  limit?: number;
}

export function filterQuestionsForSession(
  questions: Question[],
  criteria: StudyFilterCriteria
): Question[] {
  let list = [...questions];

  if (criteria.subject && !criteria.subject.startsWith('Todas')) {
    list = list.filter((q) => q.subject === criteria.subject);
  }
  if (criteria.topic && !criteria.topic.startsWith('Todos')) {
    list = list.filter((q) => q.topic === criteria.topic);
  }
  if (criteria.banca && !criteria.banca.startsWith('Todas')) {
    list = list.filter((q) => (q.exam_board ?? q.banca ?? '') === criteria.banca);
  }
  if (criteria.article && !criteria.article.startsWith('Todos')) {
    list = list.filter((q) => q.article === criteria.article);
  }
  if (criteria.difficulty && !criteria.difficulty.startsWith('Todas')) {
    list = list.filter((q) => q.legislation_date === criteria.difficulty || q.topic === criteria.difficulty);
  }

  const maxItems = criteria.limit && criteria.limit > 0 ? criteria.limit : list.length;
  return list.slice(0, maxItems);
}

export function getQuestionsByReviewCycle(
  questions: Question[],
  progressMap: Record<string, QuestionProgress>,
  cycleDays: 1 | 7 | 15 | 30,
  subject?: string
): Question[] {
  return questions.filter((q) => {
    if (subject && q.subject !== subject) return false;
    const prog = progressMap[q.id];
    if (!prog) return false;
    if (cycleDays === 1) return prog.lapses > 0 || prog.interval_days <= 1;
    if (cycleDays === 7) return prog.lapses === 0 && prog.interval_days > 1 && prog.interval_days <= 7;
    if (cycleDays === 15) return prog.interval_days > 7 && prog.interval_days <= 15;
    return prog.interval_days > 15;
  });
}

export function downloadErrorsNotebookTxt(
  questions: Question[],
  progressMap: Record<string, QuestionProgress>
): void {
  const errorQuestions = questions.filter((q) => (progressMap[q.id]?.lapses ?? 0) > 0);
  const lines = errorQuestions.map((q, idx) => {
    const lapses = progressMap[q.id]?.lapses ?? 1;
    return [
      `${idx + 1}. [${q.subject} · ${q.legislation} (${q.article})] - ${lapses} erro(s)`,
      `Enunciado: ${q.prompt}`,
      q.explanation ? `Comentário: ${q.explanation}` : '',
      '----------------------------------------',
    ]
      .filter(Boolean)
      .join('\n');
  });

  const content = lines.length > 0 ? lines.join('\n\n') : 'Nenhuma questão errada registrada até o momento.';
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'caderno-de-erros-decorei-lei.txt';
  link.click();
  URL.revokeObjectURL(url);
}

 // LAW_ARTICLE_SPLITTER_V2
// LAW_ARTICLE_SPLITTER_V4


// LAW_HEADING_STRUCTURE_V1

export function separateLawHeadings(value: string) {

  const lines = value.split('\n');

  const headings: Array<{
    level: string;
    label: string;
    title: string;
    offset: number;
  }> = [];

  const output: string[] = [];

  const pattern =
    /^[ \t]*(PARTE|LIVRO|T[ÍI]TULO|CAP[ÍI]TULO|SE[ÇC][ÃA]O|SUBSE[ÇC][ÃA]O)[ \t]+([IVXLCDM]+|\d+|GERAL|ESPECIAL|[ÚU]NIC[OA])(?:[ \t]*[-–—:][ \t]*(.+))?[ \t]*$/i;

  let offset = 0;

  for (let i = 0; i < lines.length; i++) {

    const line = lines[i];
    const match = line.match(pattern);

    if (!match) {
      output.push(line);
      offset += line.length + 1;
      continue;
    }

    let title = match[3]?.trim() || '';

    let next = i + 1;

    while (
      next < lines.length &&
      !lines[next].trim()
    ) {
      next++;
    }

    if (!title && next < lines.length) {

      const candidate = lines[next].trim();

      if (
        candidate &&
        /[A-Za-zÀ-ÿ]/.test(candidate) &&
        candidate.length <= 240 &&
        (
          candidate === candidate.toUpperCase() ||
          /^(?:D[aeo]s?|Em|Sobre)\s+/i.test(candidate)
        ) &&
        !pattern.test(candidate) &&
        !/^ART(?:IGO)?\.?\s/i.test(candidate) &&
        !/^[IVXLCDM]+(?:-[A-Z]+)?\s*[-–—:]/.test(candidate) &&
        !/^ATO DAS DISPOSIÇÕES CONSTITUCIONAIS TRANSITÓRIAS$/i.test(candidate) &&
        !/^[§(]/.test(candidate)
      ) {
        // LAW_MULTILINE_HEADING_V2
        title = candidate;
        i = next;

        while (i + 1 < lines.length) {
          const continuation = lines[i + 1].trim();

          if (
            !continuation ||
            pattern.test(continuation) ||
            /^ART(?:IGO)?\.?\s/i.test(continuation) ||
            /^[§(]/.test(continuation) ||
            /^[IVXLCDM]+(?:-[A-Z]+)?\s*[-–—:]/i.test(continuation) ||
            /^ATO DAS DISPOSIÇÕES CONSTITUCIONAIS TRANSITÓRIAS$/i.test(continuation) ||
            !/[A-ZÀ-Ü]/.test(continuation) ||
            continuation !== continuation.toUpperCase() ||
            /[.;:]$/.test(continuation) ||
            title.length + continuation.length > 240
          ) {
            break;
          }

          title += ' ' + continuation;
          i++;
        }
      }
    }

    headings.push({
      level: match[1],
      label: match[2],
      title,
      offset
    });
  }

  return {
    text: output.join('\n'),
    headings
  };
}


// LAW_HIERARCHY_V1

export type LawHeading = {
  level: string;
  label: string;
  title: string;
  offset: number;
};

function updateLawHierarchy(
  current: LawHeading[],
  incoming: LawHeading[]
): LawHeading[] {

  const levels = [
    'PARTE',
    'LIVRO',
    'TITULO',
    'CAPITULO',
    'SECAO',
    'SUBSECAO'
  ];

  const normalize = (value: string) =>
    value.normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();

  let result = [...current];

  for (const heading of incoming) {

    const rank = levels.indexOf(
      normalize(heading.level)
    );

    if (rank < 0) continue;

    result = result.filter(item =>
      levels.indexOf(normalize(item.level)) < rank
    );

    result.push(heading);
  }

  return result;
}

export function splitLawTextIntoArticles(
  rawText: string,
  materia: string,
  tituloLei: string
): Omit<LawArticleItem, 'id' | 'created_at'>[] {

  const clean = rawText
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\uE000-\uF8FF]/g, '')
    .split('\n')
    .filter(line =>
      !/^\s*https?:\/\/\S+\s*(?:\d+\/\d+)?\s*$/i.test(line) &&
      !/^\s*\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}\s+Constitui/i.test(line)
    )
    .join('\n')
    .trim();

  if (!clean) return [];

  const pattern =
    /^[ \t]*(?:Art\.|Artigo[ \t]+)[ \t]*(\d+[º°]?(?:[ \t]*[-–—][ \t]*[A-Z]+(?=[ \t.:]|$))?|único)(?=[ \t.:º°]|$)[ \t]*(?:[.:][ \t]*|[-–—][ \t]+)?/gm;

  const matches = Array.from(clean.matchAll(pattern));

  if (!matches.length) return [];

  const adctPattern =
    /^[ \t]*ATO DAS DISPOSIÇÕES CONSTITUCIONAIS TRANSITÓRIAS[ \t]*$/gm;

  const adct = Array.from(clean.matchAll(adctPattern))
    .find(item =>
      (item.index ?? 0) > (matches[0].index ?? 0)
    );

  const boundary = adct?.index ?? -1;

  let hierarchy: LawHeading[] = [];

  const result = matches.map((match, index) => {

    const previousStart = index > 0
      ? matches[index - 1].index ?? 0
      : 0;

    const currentStart = match.index ?? 0;

    const preceding = clean.slice(
      previousStart,
      currentStart
    );

    const headingInput =
      boundary >= previousStart &&
      boundary < currentStart
        ? clean.slice(boundary, currentStart)
        : preceding;

    if (
      boundary >= previousStart &&
      boundary < currentStart
    ) {
      hierarchy = [];
    }

    hierarchy = updateLawHierarchy(
      hierarchy,
      separateLawHeadings(headingInput).headings
    );


    const start = match.index ?? 0;

    let end =
      matches[index + 1]?.index ?? clean.length;

    if (boundary > start && boundary < end) {
      end = boundary;
    }

    // LAW_CONSTITUTION_CLOSING_V1
    if (
      boundary > start &&
      end === boundary &&
      match[1].replace(/[ \t\u00ba\u00b0]/g, '') === '250'
    ) {
      const segment = clean.slice(start, end);

      const closing = /^[ \t]*Bras[i\u00ed]lia,[ \t]*5[ \t]+de[ \t]+outubro[ \t]+de[ \t]+1988\.?[ \t]*$/im.exec(segment);

      if (closing && closing.index !== undefined) {
        const tail = segment.slice(closing.index);

        if (
          /Ulysses[ \t]+Guimar[a\u00e3]es/i.test(tail) &&
          /Presidente/i.test(tail)
        ) {
          end = start + closing.index;
        }
      }
    }

    const articleNumber = match[1]
      .replace(/[ \t]+/g, '')
      .replace(/[–—]/g, '-')
      .replace(/°/g, 'º');

    const isAdct =
      boundary >= 0 && start > boundary;

    return {
      materia: materia.trim() || 'Geral',
      titulo_lei: isAdct
        ? 'Ato das Disposições Constitucionais Transitórias'
        : tituloLei.trim(),
      numero_artigo: `Art. ${articleNumber}`,
      sourceOrder: index + 1,
      legislativeHierarchy: hierarchy.map(
        heading => ({ ...heading })
      ),
      texto_artigo: separateLawHeadings(
        clean.slice(start, end)
      ).text.trim(),
      is_verified: false,
    };
  });

  const seen = new Set<string>();
  const duplicates: string[] = [];

  for (const article of result) {

    const key = JSON.stringify([
      article.titulo_lei,
      article.numero_artigo
        .replace(/[º°\s]/g, '')
        .toLowerCase()
    ]);

    if (seen.has(key)) {
      duplicates.push(
        `${article.titulo_lei}: ${article.numero_artigo}`
      );
    }

    seen.add(key);
  }

  if (duplicates.length) {
    console.warn(
      '[Lei seca] Possiveis artigos duplicados:',
      duplicates
    );
  }

  return result;
}

export async function saveSubjectToSupabase(
  name: string,
  _description?: string
): Promise<{ data: SubjectItem | null; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { data: null, error: 'Supabase não configurado.' };
  }
  const { data, error } = await supabase
    .from('subjects')
    .insert({ name: name.trim()})
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as SubjectItem, error: null };
}

export async function saveLawArticlesToSupabase(
  articles: Omit<LawArticleItem, 'id' | 'created_at'>[]
): Promise<{ data: LawArticleItem[]; error: string | null }> {
  if (!isSupabaseConfigured || articles.length === 0) {
    return { data: [], error: 'Sem artigos para salvar ou Supabase não configurado.' };
  }
  // LAW_DUPLICATE_VALIDATION_V1
  const normalizeArticle = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/^art(?:igo)?\.?\s*/i, '')
      .replace(/[º°\s]/g, '');

  const keys = new Set<string>();

  for (const article of articles) {
    if (
      !article.law_identifier?.trim() ||
      !article.law_version?.trim() ||
      !article.official_source?.trim() ||
      !article.numero_artigo?.trim() ||
      !article.texto_artigo?.trim()
    ) {
      return {
        data: [],
        error: 'Existem artigos com identificação ou conteúdo incompleto.',
      };
    }

    const key = JSON.stringify([
      article.law_identifier,
      normalizeArticle(article.numero_artigo),
      article.law_version,
    ]);

    if (keys.has(key)) {
      return {
        data: [],
        error: `Artigo duplicado na importação: ${article.numero_artigo}`,
      };
    }

    keys.add(key);
  }

  const identifiers = Array.from(new Set(
    articles.map(article => article.law_identifier as string)
  ));

  const { data: existing, error: lookupError } = await supabase
    .from('law_articles')
    .select('law_identifier, numero_artigo, law_version')
    .in('law_identifier', identifiers);

  if (lookupError) {
    return { data: [], error: lookupError.message };
  }

  for (const item of existing ?? []) {
    const key = JSON.stringify([
      item.law_identifier,
      normalizeArticle(item.numero_artigo ?? ''),
      item.law_version,
    ]);

    if (keys.has(key)) {
      return {
        data: [],
        error: `O dispositivo ${item.numero_artigo} já está cadastrado nesta versão.`,
      };
    }
  }

  // LAW_STRUCTURE_TRANSACTION_V1

  const preparedArticles = articles.map(article => ({
    ...article,
    id: crypto.randomUUID()
  }));

  const devices = preparedArticles.flatMap(article => {

    const structure = extractLawDevices(
      article.numero_artigo,
      article.texto_artigo
    );

    const ids = new Map(
      structure.devices.map(device => [
        device.id,
        crypto.randomUUID()
      ])
    );

    if (structure.warnings.length) {
      console.warn(
        '[Lei seca] Revisao estrutural:',
        article.numero_artigo,
        structure.warnings
      );
    }

    return structure.devices.map(device => ({
      id: ids.get(device.id),
      law_article_id: article.id,
      parent_id: device.parentId
        ? ids.get(device.parentId) ?? null
        : null,
      device_key: device.id,
      device_type: device.type,
      label: device.label,
      reference: device.reference,
      content: device.text,
      position: device.position,
      is_revoked: article.is_revoked === true || device.revoked,
      classification_status: 'pending'
    }));
  });

  // LAW_DEVICE_TOPICS_TRANSACTION_V2

  // LAW_LOCAL_HOMOLOGATION_V1
  // Manter desativado ate a homologacao local.

  const automaticDeviceClassificationEnabled =
    Boolean(false);

  const topics = automaticDeviceClassificationEnabled
    ? await classifyLawDevices(
        devices,
        preparedArticles
      )
    : [];

  const { data, error } = await supabase.rpc(
    'save_law_structure_v2',
    {
      p_articles: preparedArticles,
      p_devices: devices,
      p_topics: topics
    }
  );

  if (!error) {
    console.info(
      '[Lei seca] Estrutura salva:',
      preparedArticles.length,
      'artigos;',
      devices.length,
      'dispositivos.'
    );
  }

  if (error) return { data: [], error: error.message };
  return { data: (data as LawArticleItem[]) ?? [], error: null };
}

export function buildProgressDiagnostic(
  questions: Question[],
  progressMap: Record<string, QuestionProgress>,
  attempts: AttemptLogItem[]
) {
  const totalAttempts = attempts.length;
  const correctAttempts = attempts.filter((a) => a.is_correct).length;
  const globalAccuracy = totalAttempts > 0 ? Math.round((correctAttempts / totalAttempts) * 100) : 0;

  const ranking = questions
    .map((q) => ({
      question: q,
      lapses: progressMap[q.id]?.lapses ?? 0,
      attempts: progressMap[q.id]?.attempts ?? 0,
    }))
    .filter((item) => item.lapses > 0)
    .sort((a, b) => b.lapses - a.lapses);

  return {
    totalAttempts,
    correctAttempts,
    globalAccuracy,
    ranking,
  };
}

