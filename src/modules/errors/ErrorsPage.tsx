import { useMemo } from 'react';
import type { Question, QuestionProgress } from '../../types';

interface ErrorsPageProps {
questions: Question[];
progressMap: Record<string, QuestionProgress>;
onPracticeErrors?: (errorQuestions: Question[]) => void;
}

export function ErrorsPage({
questions,
progressMap,
onPracticeErrors,
}: ErrorsPageProps) {
const errorItems = useMemo(() => {
return questions
  .map((q) => ({
    question: q,
    progress: progressMap[q.id],
  }))
  .filter(({ progress }) => (progress?.lapses ?? 0) > 0)
  .sort((a, b) => (b.progress?.lapses ?? 0) - (a.progress?.lapses ?? 0));
}, [questions, progressMap]);

const errorQuestions = useMemo(
() => errorItems.map((item) => item.question),
[errorItems]
);

return (
<div className="space-y-4">
  <section className="bg-white rounded-xl border border-slate-200 p-6 flex flex-wrap items-center justify-between gap-3">
    <div>
      <h2 className="text-lg font-bold text-slate-900">Caderno de Erros</h2>
      <p className="text-sm text-slate-600">
        Questões com falhas registradas para reforço direcionado.
      </p>
    </div>
    {errorQuestions.length > 0 && onPracticeErrors && (
      <button
        type="button"
        onClick={() => onPracticeErrors(errorQuestions)}
        className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer"
      >
        Treinar erros ({errorQuestions.length})
      </button>
    )}
  </section>

  <section className="space-y-3">
    {errorItems.length === 0 ? (
      <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-500">
        Nenhuma questão com erro registrado até o momento.
      </div>
    ) : (
      errorItems.map(({ question, progress }) => (
        <article key={question.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-semibold text-slate-700">
              {question.subject} — {question.legislation} ({question.article})
            </span>
            <span className="font-semibold text-rose-700">
              Falhas: {progress?.lapses ?? 0}
            </span>
          </div>
          <p className="text-sm font-medium text-slate-900">{question.prompt}</p>
          {question.explanation && (
            <p className="text-xs text-slate-600">{question.explanation}</p>
          )}
        </article>
      ))
    )}
  </section>
</div>
);
}
