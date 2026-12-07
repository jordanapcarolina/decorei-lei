import { useCallback, useMemo, useState } from 'react';
import { calculateSessionSummary } from '../engines/performanceEngine';
import type { Question, SessionAnswerRecord, SessionSummary } from '../types';

export type SessionMode = 'study' | 'review' | 'simulado';

export interface UseStudySessionOptions {
allowChangeAnswer?: boolean;
}

export function useStudySession(options?: UseStudySessionOptions) {
const allowChangeAnswer = options?.allowChangeAnswer ?? false;

const [queue, setQueue] = useState<Question[]>([]);
const [currentIndex, setCurrentIndex] = useState<number>(0);
const [mode, setMode] = useState<SessionMode>('study');
const [answersByQuestionId, setAnswersByQuestionId] = useState<Record<string, SessionAnswerRecord>>({});
const [draftChoiceByQuestionId, setDraftChoiceByQuestionId] = useState<Record<string, string>>({});
const [sessionStartMs, setSessionStartMs] = useState<number>(Date.now());
const [questionStartMs, setQuestionStartMs] = useState<number>(Date.now());
const [isFinished, setIsFinished] = useState<boolean>(false);

const currentQuestion = queue[currentIndex] ?? null;
const currentRecord = currentQuestion ? answersByQuestionId[currentQuestion.id] : undefined;
const isCurrentAnswered = Boolean(currentRecord);
const selectedChoice = currentQuestion
? currentRecord?.choice ?? draftChoiceByQuestionId[currentQuestion.id] ?? null
: null;

const startSession = useCallback(
(questions: Question[], nextMode: SessionMode = 'study') => {
  const now = Date.now();
  setQueue(questions);
  setMode(nextMode);
  setCurrentIndex(0);
  setAnswersByQuestionId({});
  setDraftChoiceByQuestionId({});
  setSessionStartMs(now);
  setQuestionStartMs(now);
  setIsFinished(false);
},
[]
);

const clearSession = useCallback(() => {
setQueue([]);
setCurrentIndex(0);
setAnswersByQuestionId({});
setDraftChoiceByQuestionId({});
setIsFinished(false);
}, []);

const goToIndex = useCallback(
(targetIdx: number) => {
  if (targetIdx < 0 || targetIdx >= queue.length) return;
  setCurrentIndex(targetIdx);
  setQuestionStartMs(Date.now());
},
[queue.length]
);

const goNext = useCallback(() => {
if (currentIndex + 1 < queue.length) {
  goToIndex(currentIndex + 1);
}
}, [currentIndex, goToIndex, queue.length]);

const goPrevious = useCallback(() => {
if (currentIndex - 1 >= 0) {
  goToIndex(currentIndex - 1);
}
}, [currentIndex, goToIndex]);

const recordAnswer = useCallback(
(questionId: string, choice: string, isCorrect: boolean) => {
  const existing = answersByQuestionId[questionId];
  if (existing && !allowChangeAnswer) {
    return existing;
  }
  const now = Date.now();
  const elapsedSec = Math.max(1, Math.round((now - questionStartMs) / 1000));
  const record: SessionAnswerRecord = {
    questionId,
    choice,
    isCorrect,
    answeredAt: now,
    responseSeconds: elapsedSec,
  };
  setAnswersByQuestionId((prev) => ({
    ...prev,
    [questionId]: record,
  }));
  setDraftChoiceByQuestionId((prev) => ({
    ...prev,
    [questionId]: choice,
  }));
  return record;
},
[allowChangeAnswer, answersByQuestionId, questionStartMs]
);

const finishSession = useCallback(() => {
setIsFinished(true);
}, []);

const reopenSession = useCallback(() => {
setIsFinished(false);
setQuestionStartMs(Date.now());
}, []);

const summary: SessionSummary = useMemo(() => {
const totalElapsedSeconds = Math.max(0, Math.round((Date.now() - sessionStartMs) / 1000));
return calculateSessionSummary({
  totalQuestions: queue.length,
  answersByQuestionId,
  totalElapsedSeconds,
});
}, [answersByQuestionId, queue.length, sessionStartMs]);

return {
queue,
currentIndex,
currentQuestion,
mode,
answersByQuestionId,
currentRecord,
isCurrentAnswered,
selectedChoice,
isFinished,
summary,
startSession,
clearSession,
goToIndex,
goNext,
goPrevious,
recordAnswer,
finishSession,
reopenSession,
};
}
