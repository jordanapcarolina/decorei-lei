export interface SafeQuestion {
  id: string;
  subject: string;
  article?: string;
  legislation?: string;
  statement: string;
  options: string[];
  correct_answer: string;
  explanation?: string;
}

export function normalizeOptions(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item ?? ''));
  }
  if (raw && typeof raw === 'object') {
    return Object.values(raw as Record<string, unknown>).map((item) => String(item ?? ''));
  }
  return [];
}

export function sanitizeQuestion(raw: unknown): SafeQuestion | null {
  if (!raw || typeof raw !== 'object') return null;
  const q = raw as Record<string, unknown>;
  const options = normalizeOptions(q.options);

  return {
    id: String(q.id ?? crypto.randomUUID()),
    subject: String(q.subject ?? 'Geral'),
    article: q.article ? String(q.article) : undefined,
    legislation: q.legislation ? String(q.legislation) : undefined,
    statement: String(q.statement ?? ''),
    options,
    correct_answer: String(q.correct_answer ?? ''),
    explanation: q.explanation ? String(q.explanation) : undefined,
  };
}

function normalizeExactText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

/* VISUAL_DUPLICATE_V1 */
type DuplicateQuestionContent = Pick<
  SafeQuestion, 'statement' | 'options'
> & {
  supportText?: string;
  visualAssets?: Array<{
    placement: string;
    optionIndex?: number;
    storagePath?: string;
    order?: number;
  }>;
};

function visualSignature(question: DuplicateQuestionContent): string {
  return JSON.stringify(
    (question.visualAssets ?? [])
      .map((asset, index) => ({
        placement: asset.placement,
        optionIndex: asset.optionIndex ?? -1,
        storagePath: asset.storagePath ?? '',
        order: asset.order ?? index,
      }))
      .sort((a, b) =>
        a.placement.localeCompare(b.placement) ||
        a.optionIndex - b.optionIndex ||
        a.order - b.order ||
        a.storagePath.localeCompare(b.storagePath)
      )
  );
}

export function isExactDuplicateQuestion(
  existingQuestions: DuplicateQuestionContent[],
  candidate: DuplicateQuestionContent
): boolean {
  const candStatement = normalizeExactText(candidate.statement || '');
  const candOptions = normalizeOptions(candidate.options).map(normalizeExactText);
  const candSupport = normalizeExactText(candidate.supportText || '');
  const candVisual = visualSignature(candidate);

  if (!candStatement) return false;

  return existingQuestions.some(existing => {
    const existingStatement = normalizeExactText(existing.statement || '');
    const existingOptions = normalizeOptions(existing.options).map(normalizeExactText);

    if (existingStatement !== candStatement) return false;
    if (existingOptions.length !== candOptions.length) return false;
    if (normalizeExactText(existing.supportText || '') !== candSupport) return false;
    if (visualSignature(existing) !== candVisual) return false;

    return existingOptions.every((option, index) =>
      option === candOptions[index]
    );
  });
}