import type { UserProfile } from '../types';

export interface MedalItem {
id: string;
title: string;
desc: string;
unlocked: boolean;
howToUnlock: string;
progressLabel: string;
}

export interface GamificationSummary {
xp: number;
level: number;
xpInCurrentLevel: number;
xpToNextLevel: number;
medals: MedalItem[];
}

function toDayNumber(dateStr?: string | null): number | null {
if (!dateStr) return null;
const clean = dateStr.slice(0, 10);
const parts = clean.split('-').map(Number);
if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
return Math.floor(Date.UTC(parts[0], parts[1] - 1, parts[2]) / 86_400_000);
}

export function getTodayISO(): string {
return new Date().toISOString().slice(0, 10);
}

export function calculateStreakUpdate(
currentStreak: number,
bestStreak: number | undefined,
lastStudyDate: string | null | undefined,
todayISO: string = getTodayISO()
): {
nextStreak: number;
nextBestStreak: number;
nextLastStudyDate: string;
} {
const safeCurrent = Math.max(0, currentStreak || 0);
const safeBest = Math.max(bestStreak || 0, safeCurrent);
const todayNum = toDayNumber(todayISO) ?? Math.floor(Date.now() / 86_400_000);
const lastNum = toDayNumber(lastStudyDate);

let nextStreak = 1;
if (lastNum === null) {
nextStreak = 1;
} else {
const diffDays = todayNum - lastNum;
if (diffDays <= 0) {
  nextStreak = Math.max(1, safeCurrent);
} else if (diffDays === 1) {
  nextStreak = safeCurrent + 1;
} else {
  nextStreak = 1;
}
}

return {
nextStreak,
nextBestStreak: Math.max(safeBest, nextStreak),
nextLastStudyDate: todayISO,
};
}

/**
 * @deprecated Motor legado mantido para compatibilidade.
 * O saldo oficial e registrado pelo Supabase.
 */
export function calculateXpGain(isCorrect: boolean): number {
return isCorrect ? 15 : 3;
}

/**
 * @deprecated Resumo legado.
 * Utilizar useGamification para o saldo oficial.
 */
export function buildGamificationSummary(params: {
profile: UserProfile | null;
totalAttempts: number;
overallAccuracy: number;
}): GamificationSummary {
const { profile, totalAttempts, overallAccuracy } = params;
const xp = Math.max(0, profile?.xp ?? 0);
const level = Math.floor(xp / 100) + 1;
const xpInCurrentLevel = xp % 100;
const xpToNextLevel = 100 - xpInCurrentLevel;
const streakDays = profile?.streak_days ?? 0;

const medals: MedalItem[] = [
{
  id: 'first',
  title: 'Primeira Lei',
  desc: 'Respondeu a 1ª questão',
  unlocked: totalAttempts >= 1,
  howToUnlock: 'Responda qualquer questão no Estudar, Revisar ou Simulados.',
  progressLabel: `${Math.min(totalAttempts, 1)}/1 questão respondida`,
},
{
  id: 'streak3',
  title: 'Constância 3D',
  desc: '3 dias seguidos',
  unlocked: streakDays >= 3,
  howToUnlock: 'Estude e registre respostas em 3 dias consecutivos.',
  progressLabel: `${Math.min(streakDays, 3)}/3 dias de sequência`,
},
{
  id: 'xp200',
  title: 'Legislador Nv. 3',
  desc: 'Alcançou 200 XP',
  unlocked: xp >= 200,
  howToUnlock: 'Acumule 200 XP (+15 XP por acerto e +3 XP por erro em treino).',
  progressLabel: `${Math.min(xp, 200)}/200 XP acumulados`,
},
{
  id: 'sharp',
  title: 'Precisão 80%+',
  desc: '80%+ de acerto (min. 10 q.)',
  unlocked: totalAttempts >= 10 && overallAccuracy >= 80,
  howToUnlock: 'Responda pelo menos 10 questões mantendo 80% ou mais de acertos.',
  progressLabel: `${overallAccuracy}% de acerto (${totalAttempts}/10 questões mínimas)`,
},
];

return { xp, level, xpInCurrentLevel, xpToNextLevel, medals };
}


// GAM_CONSOLIDATED_V1

export interface LegalRank {
  title: string;
  stars: number;
}

export function getLegalRank(level: number): LegalRank {
  if (level >= 100) return { title: 'LEX SUPREMO', stars: 7 };
  if (level >= 75) return { title: 'Excelência Jurídica', stars: 6 };
  if (level >= 50) return { title: 'Mestre da Legislação', stars: 5 };
  if (level >= 30) return { title: 'Estrategista Jurídico', stars: 4 };
  if (level >= 20) return { title: 'Intérprete Jurídico', stars: 3 };
  if (level >= 10) return { title: 'Estudioso da Lei', stars: 2 };

  return { title: 'Aprendiz Jurídico', stars: 1 };
}

export function getLevelThreshold(level: number): number {
  const n = Math.max(0, Math.floor(level) - 1);
  return 100 * n + 25 * n * (n - 1);
}

export function getProgressiveLevel(rawXp: number) {
  const xp = Number.isFinite(rawXp)
    ? Math.max(0, Math.floor(rawXp))
    : 0;

  let level = Math.max(
    1,
    Math.floor(
      (-75 + Math.sqrt(5625 + 100 * xp)) / 50
    ) + 1
  );

  while (getLevelThreshold(level + 1) <= xp) level++;
  while (level > 1 && getLevelThreshold(level) > xp) level--;

  const currentThreshold = getLevelThreshold(level);
  const nextThreshold = getLevelThreshold(level + 1);
  const xpPerLevel = nextThreshold - currentThreshold;

  return {
    xp,
    level,
    xpPerLevel,
    xpInCurrentLevel: xp - currentThreshold,
    xpToNextLevel: nextThreshold - xp,
    rank: getLegalRank(level)
  };
}

export type QuestionComplexity = 1 | 2 | 3 | 4 | 5;

export const COMPLEXITY_RULES = [
  { level: 1, label: 'Muito fácil', xp: 10 },
  { level: 2, label: 'Fácil', xp: 15 },
  { level: 3, label: 'Intermediária', xp: 20 },
  { level: 4, label: 'Difícil', xp: 30 },
  { level: 5, label: 'Muito difícil', xp: 40 }
] as const;

export function estimateQuestionComplexity(question: {
  prompt?: string;
  payload?: unknown;
}): QuestionComplexity {
  const prompt = String(question.prompt ?? '');

  const payload =
    question.payload && typeof question.payload === 'object'
      ? question.payload as Record<string, unknown>
      : {};

  const explicit = Number(payload.complexity);

  if (
    Number.isInteger(explicit) &&
    explicit >= 1 &&
    explicit <= 5
  ) {
    return explicit as QuestionComplexity;
  }

  let score = 1;

  if (prompt.length >= 350) score++;
  if (prompt.length >= 850) score++;

  const references = prompt.match(
    /\b(?:art(?:igo)?\.?\s*\d+|súmula\s*\d+|inciso\s+[IVXLCDM]+)\b/gi
  ) ?? [];

  if (references.length >= 2) score++;

  if (
    /caso concreto|situação hipotética|jurisprudência|entendimento jurisprudencial/i
      .test(prompt)
  ) {
    score++;
  }

  return Math.min(5, score) as QuestionComplexity;
}

export function getComplexityReward(
  complexity: QuestionComplexity,
  correct: boolean
): number {
  if (!correct) return 3;

  return COMPLEXITY_RULES.find(
    rule => rule.level === complexity
  )?.xp ?? 20;
}

export function buildLearningAchievements(params: {
  distinct: number;
  correctDistinct: number;
  recovered: number;
  difficultCorrect: number;
  masteredSubjects: number;
  constitutionalMastery: boolean;
  xp: number;
}): MedalItem[] {
  const p = params;

  const medals: MedalItem[] = [];

  function add(
    id: string,
    title: string,
    description: string,
    value: number,
    target: number
  ) {
    medals.push({
      id,
      title,
      desc: description,
      unlocked: value >= target,
      howToUnlock: description,
      progressLabel: `${Math.min(value, target)}/${target}`
    });
  }

  add('first','Primeira Lei',
    'Responder a primeira questão.',p.distinct,1);

  add('distinct10','Iniciação Jurídica',
    'Responder 10 questões distintas.',p.distinct,10);

  add('distinct50','Exploradora da Lei',
    'Responder 50 questões distintas.',p.distinct,50);

  add('distinct100','Conhecimento Consolidado',
    'Responder 100 questões distintas.',p.distinct,100);

  add('distinct500','Biblioteca Mental',
    'Responder 500 questões distintas.',p.distinct,500);

  add('distinct1000','Mil Questões',
    'Responder 1.000 questões distintas.',p.distinct,1000);

  add('recovered10','Superação',
    'Recuperar 10 questões anteriormente erradas.',p.recovered,10);

  add('recovered50','Evolução Contínua',
    'Recuperar 50 questões anteriormente erradas.',p.recovered,50);

  add('recovered100','Mestre dos Erros',
    'Recuperar 100 questões anteriormente erradas.',p.recovered,100);

  add('difficult10','Desafio Jurídico',
    'Acertar 10 questões classificadas como difíceis.',p.difficultCorrect,10);

  add('difficult50','Especialista',
    'Acertar 50 questões classificadas como difíceis.',p.difficultCorrect,50);

  add('difficult100','Alta Complexidade',
    'Acertar 100 questões classificadas como difíceis.',p.difficultCorrect,100);

  add('mastery1','Domínio Disciplinar',
    'Dominar uma disciplina.',p.masteredSubjects,1);

  add('mastery3','Multidisciplinar',
    'Dominar três disciplinas.',p.masteredSubjects,3);

  add('constitutional','Constitucionalista',
    'Dominar Direito Constitucional.',
    Number(p.constitutionalMastery),1);

  const accuracy = p.distinct
    ? 100 * p.correctDistinct / p.distinct
    : 0;

  for (const [id,title,minimum,target] of [
    ['accuracy80','Precisão Jurídica',30,80],
    ['accuracy90','Alta Precisão',50,90],
    ['accuracy95','Excelência Técnica',100,95]
  ] as const) {
    medals.push({
      id,
      title,
      desc: `${target}% de acerto em pelo menos ${minimum} questões distintas.`,
      unlocked: p.distinct >= minimum && accuracy >= target,
      howToUnlock: `Alcançar ${target}% com amostra mínima de ${minimum} questões.`,
      progressLabel: `${Math.round(accuracy)}% · ${p.distinct}/${minimum} questões`
    });
  }

  return medals;
}
