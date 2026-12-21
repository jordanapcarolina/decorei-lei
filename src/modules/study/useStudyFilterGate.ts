import { useMemo, useState } from 'react';

export interface FilterableQuestion {
  id: string;
  subject?: string;
  [key: string]: unknown;
}

export const ALL_SUBJECTS_VALUE = '__ALL__';

export function useStudyFilterGate<T extends FilterableQuestion>(questions: T[]) {
  const [selectedSubject, setSelectedSubject] = useState<string>(ALL_SUBJECTS_VALUE);
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [hasStarted, setHasStarted] = useState<boolean>(false);

  const subjects = useMemo(() => {
    const set = new Set<string>();
    for (const q of questions) {
      const subj = String(q.subject ?? '').trim();
      if (subj) set.add(subj);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [questions]);

  const hasRegisteredSubjects = subjects.length > 0;

  const filteredQuestions = useMemo(() => {
    if (!hasStarted) return [];
    const bySubject =
      selectedSubject === ALL_SUBJECTS_VALUE
        ? questions
        : questions.filter(
            (q) => String(q.subject ?? '').trim() === selectedSubject
          );
    const safeLimit = Math.max(1, Number(questionCount) || 1);
    return bySubject.slice(0, safeLimit);
  }, [hasStarted, questions, selectedSubject, questionCount]);

  function openPanel() {
    setHasStarted(true);
  }

  function resetPanel() {
    setHasStarted(false);
  }

  function handleSubjectChange(nextSubject: string) {
    setSelectedSubject(nextSubject);
    setHasStarted(false);
  }

  function handleCountChange(nextCount: number) {
    setQuestionCount(Math.max(1, Number(nextCount) || 1));
    setHasStarted(false);
  }

  return {
    subjects,
    hasRegisteredSubjects,
    selectedSubject,
    questionCount,
    hasStarted,
    filteredQuestions,
    openPanel,
    resetPanel,
    handleSubjectChange,
    handleCountChange,
  };
}
