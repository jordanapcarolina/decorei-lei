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

export function calculateXpGain(isCorrect: boolean): number {
return isCorrect ? 15 : 3;
}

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
