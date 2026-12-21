import { supabase } from './supabaseClient';

export interface RemoteAchievement {
  id: string;
  title: string;
  category: string;
  description: string;
  value: number;
  target: number;
  minimumSample: number;
  sample: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

export interface RemoteGoal {
  id: string;
  title: string;
  goal_type: string;
  subject: string | null;
  period_type: string;
  target: number;
  currentValue: number;
  available: boolean;
  completed: boolean;
  active: boolean;
}

export interface XpEvent {
  id: string;
  event_type: string;
  xp: number;
  subject: string | null;
  complexity: number | null;
  reason: string;
  source: string;
  created_at: string;
}

export interface GamificationData {
  summary: {
    xp: number;
    legacyXp: number;
    earnedXp: number;
    level: number;
    xpInCurrentLevel: number;
    xpToNextLevel: number;
    xpPerLevel: number;
    rank: string;
    stars: number;
  };
  achievements: {
    newAchievements: number;
    achievements: RemoteAchievement[];
  };
  goals: RemoteGoal[];
}

export async function loadGamification(
  userId: string
): Promise<GamificationData> {
  const { data: auth } = await supabase.auth.getUser();

  if (auth.user?.id !== userId) {
    throw new Error('Sessão de usuário inválida.');
  }

  const { data, error } = await supabase.rpc(
    'refresh_gamification_v1'
  );

  if (error) throw error;

  if (
    !data?.summary ||
    !Number.isFinite(Number(data.summary.xp)) ||
    !Array.isArray(data.achievements?.achievements) ||
    !Array.isArray(data.goals)
  ) {
    throw new Error('Resposta de gamificação inválida.');
  }

  return data as GamificationData;
}

export async function loadXpHistory(
  userId: string,
  offset = 0,
  limit = 50
): Promise<XpEvent[]> {
  const { data, error } = await supabase
    .from('gamification_xp_events')
    .select('id,event_type,xp,subject,complexity,reason,source,created_at')
    .eq('user_id',userId)
    .order('created_at',{ascending:false})
    .order('id',{ascending:false})
    .range(offset,offset + limit - 1);

  if (error) throw error;

  return (data ?? []) as XpEvent[];
}

export async function saveLearningGoal(
  userId: string,
  goal: {
    title: string;
    goal_type: string;
    subject: string | null;
    period_type: string;
    target: number;
  },
  goalId?: string
) {
  if (!goal.title.trim()) {
    throw new Error('Informe o nome da meta.');
  }

  if (!Number.isFinite(goal.target) || goal.target <= 0) {
    throw new Error('Informe uma meta válida.');
  }

  if (goal.goal_type === 'accuracy' && goal.target > 100) {
    throw new Error('A precisão não pode superar 100%.');
  }

  const query = goalId
    ? supabase
        .from('gamification_goals')
        .update(goal)
        .eq('id',goalId)
        .eq('user_id',userId)
    : supabase
        .from('gamification_goals')
        .insert({...goal,user_id:userId});

  const { error } = await query.select('id').single();

  if (error) throw error;
}

export async function removeLearningGoal(
  userId: string,
  goalId: string
) {
  const { error } = await supabase
    .from('gamification_goals')
    .update({active:false})
    .eq('id',goalId)
    .eq('user_id',userId)
    .select('id')
    .single();

  if (error) throw error;
}

export async function loadGoalHistory(userId:string) {
  const { data,error } = await supabase
    .from('gamification_goal_history')
    .select('*')
    .eq('user_id',userId)
    .order('completed_at',{ascending:false})
    .limit(100);

  if (error) throw error;
  return data ?? [];
}

// GAM05_H2_SUBJECT_METRICS_V1

export interface SubjectEvolution {
  subject:string;
  bankTotal:number;
  answered:number;
  correct:number;
  incorrect:number;
  recovered:number;
  accuracy:number|null;
  coverage:number;
  earnedXp:number;
  scheduledReviews:number;
  lawReadings:number;
  masteredFlashcards:number;
  mastered:boolean;
}

export async function loadSubjectEvolution(
  userId:string
):Promise<SubjectEvolution[]> {

  const auth = await supabase.auth.getUser();

  if (auth.error || auth.data.user?.id !== userId) {
    throw new Error('Sessão inválida.');
  }

  const {data,error} = await supabase.rpc(
    'get_gamification_subjects_v1'
  );

  if (error) throw error;

  if (!Array.isArray(data)) {
    throw new Error('Indicadores indisponíveis.');
  }

  const numericFields = [
    'bankTotal','answered','correct','incorrect',
    'recovered','coverage','earnedXp',
    'scheduledReviews','lawReadings',
    'masteredFlashcards'
  ];

  for (const row of data) {

    if (
      !row ||
      typeof row.subject !== 'string' ||
      typeof row.mastered !== 'boolean' ||
      numericFields.some(key =>
        typeof row[key] !== 'number' ||
        !Number.isFinite(row[key]) ||
        row[key] < 0
      ) ||
      (
        row.accuracy !== null &&
        (
          typeof row.accuracy !== 'number' ||
          !Number.isFinite(row.accuracy) ||
          row.accuracy < 0 ||
          row.accuracy > 100
        )
      )
    ) {
      throw new Error('Indicadores inconsistentes.');
    }
  }

  const current = await supabase.auth.getUser();

  if (current.error || current.data.user?.id !== userId) {
    throw new Error('Sessão alterada.');
  }

  return data as SubjectEvolution[];
}
