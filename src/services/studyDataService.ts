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
}

export async function loadStudyBootstrapData(userId?: string): Promise<StudyBootstrapData> {
if (!isSupabaseConfigured) {
return {
  questions: [],
  subjects: [],
  lawArticles: [],
  progressMap: {},
  profile: null,
  attempts: [],
  reports: [],
};
}

const [qRes, sRes, lRes, pRes, profRes, attRes, repRes] = await Promise.all([
supabase.from('questions').select('*').eq('active', true),
supabase.from('subjects').select('*').order('name', { ascending: true }),
supabase.from('law_articles').select('*'),
userId
  ? supabase.from('question_progress').select('*').eq('user_id', userId)
  : Promise.resolve({ data: [], error: null }),
userId
  ? supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  : Promise.resolve({ data: null, error: null }),
userId
  ? supabase
      .from('attempt_logs')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(300)
  : Promise.resolve({ data: [], error: null }),
userId
  ? supabase
      .from('question_reports')
      .select('*')
      .order('created_at', { ascending: false })
  : Promise.resolve({ data: [], error: null }),
]);

const progressMap: Record<string, QuestionProgress> = {};
if (!pRes.error && Array.isArray(pRes.data)) {
for (const row of pRes.data as QuestionProgress[]) {
  progressMap[row.question_id] = row;
}
}

return {
questions: !qRes.error && Array.isArray(qRes.data) ? (qRes.data as Question[]) : [],
subjects: !sRes.error && Array.isArray(sRes.data) ? (sRes.data as SubjectItem[]) : [],
lawArticles: !lRes.error && Array.isArray(lRes.data) ? (lRes.data as LawArticleItem[]) : [],
progressMap,
profile: !profRes.error ? ((profRes.data as UserProfile | null) ?? null) : null,
attempts: !attRes.error && Array.isArray(attRes.data) ? (attRes.data as AttemptLogItem[]) : [],
reports: !repRes.error && Array.isArray(repRes.data) ? (repRes.data as QuestionReport[]) : [],
};
}
