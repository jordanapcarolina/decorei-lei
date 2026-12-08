import { useMemo } from 'react';
import { getQuestionDifficulty } from '../../engines/performanceEngine';
import type { AttemptLogItem, Question, QuestionProgress } from '../../types';

interface StatsPageProps {
questions: Question[];
progressMap: Record<string, QuestionProgress>;
attempts: AttemptLogItem[];
}

export function StatsPage({ questions, progressMap, attempts }: StatsPageProps) {
const metrics = useMemo(() => {
const answeredCount = attempts.length;
const correctCount = attempts.filter((a) => a.is_correct).length;
const accuracy =
  answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
const avgSeconds =
  answeredCount > 0
    ? Math.round(
        attempts.reduce((acc, item) => acc + (item.response_seconds || 0), 0) /
          answeredCount
      )
    : 0;

const hardCount = questions.filter(
  (q) => getQuestionDifficulty(q, progressMap[q.id]) !== 'Fácil'
).length;

return { answeredCount, correctCount, accuracy, avgSeconds, hardCount };
}, [attempts, progressMap, questions]);

return (
<div className="space-y-6">
  <section className="bg-white rounded-xl border border-slate-200 p-6">
    <h2 className="text-lg font-bold text-slate-900">Desempenho</h2>
    <p className="text-sm text-slate-600 mt-1">
      Métricas calculadas apenas sobre as questões efetivamente respondidas.
    </p>

    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5">
      <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
        <div className="text-xs text-slate-500">Aproveitamento</div>
        <div className="text-lg font-bold text-slate-900">{metrics.accuracy}%</div>
      </div>
      <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
        <div className="text-xs text-slate-500">Respostas Registradas</div>
        <div className="text-lg font-bold text-slate-900">
          {metrics.correctCount} / {metrics.answeredCount}
        </div>
      </div>
      <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
        <div className="text-xs text-slate-500">Tempo Médio</div>
        <div className="text-lg font-bold text-slate-900">{metrics.avgSeconds}s</div>
      </div>
      <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
        <div className="text-xs text-slate-500">Difíceis / Muito Difíceis</div>
        <div className="text-lg font-bold text-slate-900">{metrics.hardCount}</div>
      </div>
    </div>
  </section>

  <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
    <h3 className="text-base font-semibold text-slate-900">Últimas tentativas</h3>
    {attempts.length === 0 ? (
      <p className="text-sm text-slate-500">Nenhuma tentativa registrada ainda.</p>
    ) : (
      <div className="divide-y divide-slate-100">
        {attempts.slice(0, 15).map((item) => (
          <div
            key={item.id}
            className="py-2.5 flex items-center justify-between text-sm gap-3"
          >
            <span className="text-slate-700">
              {item.article || item.question_id} — {item.response_seconds}s
            </span>
            <span
              className={`font-semibold ${
                item.is_correct ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {item.is_correct ? 'Acerto' : 'Erro'}
            </span>
          </div>
        ))}
      </div>
    )}
  </section>
</div>
);
}
