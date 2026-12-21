import type {
DifficultyLevel,
Question,
QuestionProgress,
SessionAnswerRecord,
SessionSummary,
} from '../types';

export interface ReviewBucketSubject {
subjectName: string;
count: number;
errCount: number;
okCount: number;
questions: Question[];
}

export interface ReviewBucket {
key: '1d' | '7d' | '15d' | '30d';
label: string;
days: number;
dateLabel: string;
dateISO: string;
questions: Question[];
subjects: ReviewBucketSubject[];
}

export function getQuestionDifficulty(
_question: Question,
progress?: QuestionProgress
): DifficultyLevel {
const lapses = progress?.lapses ?? 0;
const avgSec = progress?.last_response_seconds ?? 0;
if (lapses >= 2 || avgSec >= 75) return 'Muito Difícil';
if (lapses === 1 || avgSec >= 40) return 'Difícil';
return 'Fácil';
}

export function calculateSessionSummary(params: {
totalQuestions: number;
answersByQuestionId: Record<string, SessionAnswerRecord>;
totalElapsedSeconds: number;
}): SessionSummary {
const { totalQuestions, answersByQuestionId, totalElapsedSeconds } = params;
const records = Object.values(answersByQuestionId);
const answeredCount = records.length;
const unansweredCount = Math.max(0, totalQuestions - answeredCount);
const correctCount = records.filter((r) => r.isCorrect).length;
const wrongCount = Math.max(0, answeredCount - correctCount);
const accuracyOnAnswered =
answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;

return {
totalQuestions,
answeredCount,
unansweredCount,
correctCount,
wrongCount,
accuracyOnAnswered,
totalElapsedSeconds: Math.max(0, Math.round(totalElapsedSeconds)),
};
}

export function buildSpacedReviewBuckets(params: {
questions: Question[];
progressMap: Record<string, QuestionProgress>;
nowMs?: number;
}): ReviewBucket[] {
const { questions, progressMap, nowMs = Date.now() } = params;
const dayMs = 86_400_000;

const bucketDefs: Array<{ key: '1d' | '7d' | '15d' | '30d'; label: string; days: number }> = [
{ key: '1d', label: 'Ciclo 1 Dia', days: 1 },
{ key: '7d', label: 'Ciclo 7 Dias', days: 7 },
{ key: '15d', label: 'Ciclo 15 Dias', days: 15 },
{ key: '30d', label: 'Ciclo 30 Dias', days: 30 },
];

const trackedQuestions = questions.filter((q) => {
const p = progressMap[q.id];
return (p?.attempts ?? 0) > 0 || (p?.lapses ?? 0) > 0;
});

return bucketDefs.map((b) => {
const targetTs = nowMs + b.days * dayMs;

const matched = trackedQuestions.filter((q) => {
  const p = progressMap[q.id];
  const nextReview = p?.next_review ?? 0;
  const interval = p?.interval_days ?? 1;

  if (nextReview <= 0 || nextReview > nowMs) return false;

  if (b.days === 1) return interval <= 1;
  if (b.days === 7) return interval > 1 && interval <= 7;
  if (b.days === 15) return interval > 7 && interval <= 15;
  return interval > 15;
});

    const bySubject: Record<string, Question[]> = {};
matched.forEach((q) => {
  const subj = q.subject || 'Geral';
  if (!bySubject[subj]) bySubject[subj] = [];
  bySubject[subj].push(q);
});

return {
  ...b,
  dateLabel: new Date(targetTs).toLocaleDateString('pt-BR'),
  dateISO: new Date(targetTs).toISOString().slice(0, 10),
  questions: matched,
  subjects: Object.entries(bySubject).map(([subjectName, qs]) => {
    const errCount = qs.filter((item) => (progressMap[item.id]?.lapses ?? 0) > 0).length;
    const okCount = qs.length - errCount;
    return {
      subjectName,
      count: qs.length,
      errCount,
      okCount,
      questions: qs,
    };
  }),
};
});
}
