export interface QuestionWithSubject {
  id?: string;
  subject?: string;
  is_test?: boolean;
  tag?: string;
  [key: string]: unknown;
}

export function isTestQuestion(q: QuestionWithSubject): boolean {
  if (q.is_test === true) return true;
  const subj = String(q.subject ?? '').trim().toLowerCase();
  const tag = String(q.tag ?? '').trim().toLowerCase();
  return subj === 'teste' || tag === 'teste';
}

/**
 * Retorna questões de teste (ex.: as 15 iniciais) junto com as da matéria escolhida,
 * colocando as de teste primeiro e as demais cadastradas em seguida.
 * Se selectedSubject for vazio ou '__ALL__', mantém todas.
 */
export function buildQuestionsForSubject<T extends QuestionWithSubject>(
  allQuestions: T[],
  selectedSubject: string,
  allSubjectsValue = '__ALL__'
): T[] {
  const testQuestions = allQuestions.filter((q) => isTestQuestion(q));
  const nonTestQuestions = allQuestions.filter((q) => !isTestQuestion(q));

  const subjectMatch = (q: T) =>
    !selectedSubject ||
    selectedSubject === allSubjectsValue ||
    String(q.subject ?? '').trim().toLowerCase() ===
      selectedSubject.trim().toLowerCase();

  const matchingNonTest = nonTestQuestions.filter(subjectMatch);

  // Evita duplicar caso alguma questão de teste já tenha sido contada
  const seenIds = new Set<string>();
  const ordered: T[] = [];

  for (const q of [...testQuestions, ...matchingNonTest]) {
    const key = q.id ? String(q.id) : JSON.stringify(q);
    if (!seenIds.has(key)) {
      seenIds.add(key);
      ordered.push(q);
    }
  }

  return ordered;
}
