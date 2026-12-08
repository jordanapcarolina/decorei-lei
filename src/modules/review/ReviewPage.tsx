import { useMemo, useState } from 'react';
import { buildSpacedReviewBuckets } from '../../engines/performanceEngine';
import type { Question, QuestionProgress } from '../../types';

interface ReviewPageProps {
questions: Question[];
progressMap: Record<string, QuestionProgress>;
onStartReviewSession?: (selectedQuestions: Question[]) => void;
}

export function ReviewPage({
questions,
progressMap,
onStartReviewSession,
}: ReviewPageProps) {
const buckets = useMemo(
() => buildSpacedReviewBuckets({ questions, progressMap }),
[questions, progressMap]
);

const [selectedKey, setSelectedKey] = useState<'1d' | '7d' | '15d' | '30d'>('1d');
const activeBucket = buckets.find((b) => b.key === selectedKey) ?? buckets[0];

return (
<div className="space-y-6">
  <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Revisão Espaçada (SRS)</h2>
        <p className="text-sm text-slate-600">
          Ciclos de 1, 7, 15 e 30 dias calculados pelas datas reais de vencimento.
        </p>
      </div>
      {activeBucket && activeBucket.questions.length > 0 && onStartReviewSession && (
        <button
          type="button"
          onClick={() => onStartReviewSession(activeBucket.questions)}
          className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer"
        >
          Revisar {activeBucket.label} ({activeBucket.questions.length})
        </button>
      )}
    </div>

    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {buckets.map((bucket) => {
        const isSelected = bucket.key === activeBucket?.key;
        return (
          <button
            key={bucket.key}
            type="button"
            onClick={() => setSelectedKey(bucket.key)}
            className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
              isSelected
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
            }`}
          >
            <div className="text-xs opacity-80">{bucket.dateLabel}</div>
            <div className="text-base font-bold mt-0.5">{bucket.label}</div>
            <div className="text-sm mt-2">{bucket.questions.length} questões</div>
          </button>
        );
      })}
    </div>
  </section>

  {activeBucket && (
    <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
      <h3 className="text-base font-semibold text-slate-900">
        Detalhamento — {activeBucket.label} ({activeBucket.dateLabel})
      </h3>
      {activeBucket.subjects.length === 0 ? (
        <p className="text-sm text-slate-500">Nenhuma questão programada neste ciclo.</p>
      ) : (
        <div className="divide-y divide-slate-100">
          {activeBucket.subjects.map((subj) => (
            <div key={subj.subjectName} className="py-3 flex items-center justify-between text-sm">
              <span className="font-medium text-slate-800">{subj.subjectName}</span>
              <span className="text-slate-600">
                {subj.count} questões ({subj.okCount} acertos / {subj.errCount} erros)
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  )}
</div>
);
}
