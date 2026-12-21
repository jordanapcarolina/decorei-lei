import { isSupabaseConfigured, supabase } from './supabaseClient';
import type {
  AttemptLogItem,
  LawArticleItem,
  Question,
  QuestionProgress,
  QuestionReport,
  SubjectItem,
  UserProfile,
} from '../types';

export interface StudyBootstrapData {
  questions: Question[];
  subjects: SubjectItem[];
  lawArticles: LawArticleItem[];
  progressMap: Record<string, QuestionProgress>;
  profile: UserProfile | null;
  attempts: AttemptLogItem[];
  reports: QuestionReport[];
  loadErrors: string[];
}

const ATTEMPT_LOG_PAGE_SIZE = 500;

// LAW_PAGINATION_V1
const LAW_ARTICLE_PAGE_SIZE = 500;

async function loadAllLawArticles() {
  const articles: LawArticleItem[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from('law_articles')
      .select('*')
      .order('id', { ascending: true })
      .range(
        offset,
        offset + LAW_ARTICLE_PAGE_SIZE - 1
      );

    if (error) {
      return {
        data: articles,
        error,
      };
    }

    const page = (data ?? []) as LawArticleItem[];

    articles.push(...page);

    if (page.length === 0) {
      break;
    }

    offset += page.length;
  }

  return {
    data: articles,
    error: null,
  };
}


async function loadAllAttemptLogs(userId: string) {
  const allAttempts: AttemptLogItem[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from('attempt_logs')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + ATTEMPT_LOG_PAGE_SIZE - 1);

    if (error) return { data: allAttempts, error };

    const batch = Array.isArray(data) ? data as AttemptLogItem[] : [];
    allAttempts.push(...batch);

    if (batch.length === 0) break;
    offset += batch.length;
  }

  return { data: allAttempts, error: null };
}

// FUNCTIONAL_PACK_V1
async function loadAllQuestions() {
  const rows: Array<Question & { statement?: string }> = [];
  for (let offset = 0; ; ) {
    const { data, error } = await supabase.from('questions').select('*')
      .eq('active', true).order('id', { ascending: true }).range(offset, offset + 499);
    if (error) return { data: rows, error };
    const page = (data ?? []) as Array<Question & { statement?: string }>;
    rows.push(...page);
    if (!page.length) return { data: rows, error: null };
    offset += page.length;
  }
}

async function loadAllProgress(userId: string) {
  const rows: QuestionProgress[] = [];
  for (let offset = 0; ; ) {
    const { data, error } = await supabase.from('question_progress').select('*')
      .eq('user_id', userId).order('question_id', { ascending: true }).range(offset, offset + 499);
    if (error) return { data: rows, error };
    const page = (data ?? []) as QuestionProgress[];
    rows.push(...page);
    if (!page.length) return { data: rows, error: null };
    offset += page.length;
  }
}

export async function loadStudyBootstrapData(
  userId?: string
): Promise<StudyBootstrapData> {
  if (!isSupabaseConfigured) {
    return {
      questions: [],
      subjects: [],
      lawArticles: [],
      progressMap: {},
      profile: null,
      attempts: [],
      reports: [],
      loadErrors: ['Supabase não está configurado. Os dados remotos não foram carregados.'],
    };
  }

  const [qRes, sRes, lRes, pRes, profRes, attRes, repRes] = await Promise.all([
    loadAllQuestions(),
    supabase.from('subjects').select('*').order('name', { ascending: true }),
    loadAllLawArticles(),
    userId
      ? loadAllProgress(userId)
      : Promise.resolve({ data: [], error: null }),
    userId
      ? supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    userId
      ? loadAllAttemptLogs(userId)
      : Promise.resolve({ data: [], error: null }),
    userId
      ? supabase.from('question_reports').select('*').order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);

  const loadErrors: string[] = [];

  if (qRes.error) loadErrors.push(`Questões: ${qRes.error.message}`);
  if (sRes.error) loadErrors.push(`Matérias: ${sRes.error.message}`);
  if (lRes.error) loadErrors.push(`Artigos de lei: ${lRes.error.message}`);
  if (pRes.error) loadErrors.push(`Progresso: ${pRes.error.message}`);
  if (profRes.error) loadErrors.push(`Perfil: ${profRes.error.message}`);
  if (attRes.error) loadErrors.push(`Histórico de respostas: ${attRes.error.message}`);
  if (repRes.error) loadErrors.push(`Relatórios: ${repRes.error.message}`);

  const progressMap: Record<string, QuestionProgress> = {};

  if (!pRes.error && Array.isArray(pRes.data)) {
    for (const row of pRes.data as QuestionProgress[]) {
      progressMap[row.question_id] = row;
    }
  }

  return {
    questions: !qRes.error && Array.isArray(qRes.data)
      ? qRes.data.map((row) => ({
          ...row,
          prompt: String(row.prompt ?? row.statement ?? row.full_text ?? ''),
          full_text: String(row.full_text ?? row.statement ?? row.prompt ?? ''),
        })) as Question[]
      : [],
    subjects: !sRes.error && Array.isArray(sRes.data) ? sRes.data as SubjectItem[] : [],
    lawArticles: !lRes.error && Array.isArray(lRes.data) ? lRes.data as LawArticleItem[] : [],
    progressMap,
    profile: !profRes.error ? (profRes.data as UserProfile | null) ?? null : null,
    attempts: Array.isArray(attRes.data) ? attRes.data as AttemptLogItem[] : [],
    reports: !repRes.error && Array.isArray(repRes.data) ? repRes.data as QuestionReport[] : [],
    loadErrors,
  };
}