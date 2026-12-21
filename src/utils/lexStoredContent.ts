import type { Question } from '../types';

export function getStoredAlternativeComment(
  question: Question,
  index: number
): string {
  const letter = String.fromCharCode(65 + index);
  const stored = question.payload?.lexAnalysis;

  if (question.payload?.answerConfirmed !== true) {
    return '';
  }

  if (stored && (
    stored.status !== 'ready' ||
    stored.correctLetter !==
      String.fromCharCode(65 + (question.payload.correctIndex ?? -1))
  )) {
    return '';
  }

  if (
    stored?.status === 'ready' &&
    stored.correctLetter ===
      String.fromCharCode(65 + (question.payload.correctIndex ?? -1))
  ) {
    const alternative = stored.alternatives?.find(
      item => item.letter.trim().toUpperCase() === letter
    );

    if (alternative?.explanation?.trim()) {
      return alternative.explanation.trim();
    }
  }

  const explanation = question.explanation?.trim() || '';

  if (!explanation) return '';

  const pattern =
    /(?:^|\n)\s*(?:\*\*)?(?:Alternativa\s+([A-Z])\s*[:.)-]|([A-Z])[.)]\s*(?:Incorreta|Correta|Não confirmada)\s*:)\s*(?:\*\*)?/gim;

  const matches = Array.from(explanation.matchAll(pattern));

  const position = matches.findIndex(
    match => (match[1] || match[2]).toUpperCase() === letter
  );

  if (position < 0) return '';

  const current = matches[position];

  const start =
    (current.index ?? 0) + current[0].length;

  const end =
    matches[position + 1]?.index ?? explanation.length;

  const comment = explanation
    .slice(start, end)
    .split(/\n\s*(?:\*\*)?(?:Fundamentação jurídica|Fundamentação legal|Lei seca|Pegadinhas|Prazos e exceções|Conclusão|Explicação geral)\s*[:\n]/i)[0]
    .trim();

  return comment;
}