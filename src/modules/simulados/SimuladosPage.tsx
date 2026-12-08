import { useEffect, useState } from 'react';
import { useStudySession } from '../../hooks/useStudySession';
import { QuestionCard } from '../study/QuestionCard';
import type { Question } from '../../types';

interface SimuladosPageProps {
questions: Question[];
onFinishSimulado?: (summary: {
totalQuestions: number;
answeredCount: number;
unansweredCount: number;
correctCount: number;
wrongCount: number;
accuracyOnAnswered: number;
totalElapsedSeconds: number;
}) => void;
}

export function SimuladosPage({ questions, onFinishSimulado }: SimuladosPageProps) {
const [questionLimit, setQuestionLimit] = useState<number>(10);
const pool = questions.slice(0, Math.max(1, questionLimit));

const {
queue,
currentIndex,
currentQuestion,
selectedChoice,
isCurrentAnswered,
isFinished,
summary,
startSession,
goNext,
goPrevious,
recordAnswer,
finishSession,
reopenSession,
} = useStudySession({ allowChangeAnswer: true });

useEffect(() => {
startSession(pool, 'simulado');
}, [pool, startSession]);

const handleFinish = () => {
finishSession();
if (onFinishSimulado) {
  onFinishSimulado(summary);
}
};

if (queue.length === 0) {
return (
  <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-600">
    Nenhuma questão disponível para montar o simulado.
  </div>
);
}

if (isFinished) {
return (
  <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
    <h2 className="text-lg font-bold text-slate-900">Resultado do Simulado</h2>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
      <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
        <div className="text-slate-500">Respondidas</div>
        <div className="font-bold text-slate-900">
          {summary.answeredCount} / {summary.totalQuestions}
        </div>
      </div>
      <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
        <div className="text-slate-500">Em branco</div>
        <div className="font-bold text-slate-900">{summary.unansweredCount}</div>
      </div>
      <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
        <div className="text-slate-500">Acertos</div>
        <div className="font-bold text-slate-900">{summary.correctCount}</div>
      </div>
      <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
        <div className="text-slate-500">Aproveitamento</div>
        <div className="font-bold text-slate-900">{summary.accuracyOnAnswered}%</div>
      </div>
    </div>
    <div className="flex gap-3">
      <button
        type="button"
        onClick={reopenSession}
        className="px-4 py-2 rounded-lg bg-slate-100 text-slate-800 text-sm font-medium hover:bg-slate-200 cursor-pointer"
      >
        Revisar respostas
      </button>
      <button
        type="button"
        onClick={() => startSession(pool, 'simulado')}
        className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer"
      >
        Novo simulado
      </button>
    </div>
  </div>
);
}

return (
<div className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-slate-200 px-4 py-3 text-sm">
    <div className="flex items-center gap-3">
      <span className="font-semibold text-slate-900">
        Questão {currentIndex + 1} de {queue.length}
      </span>
      <label className="text-xs text-slate-600 flex items-center gap-1.5">
        Qtd.:
        <select
          value={questionLimit}
          onChange={(e) => setQuestionLimit(Number(e.target.value))}
          className="border border-slate-300 rounded px-2 py-1 text-xs bg-white"
        >
          <option value={5}>5</option>
          <option value={10}>10</option>
          <option value={20}>20</option>
        </select>
      </label>
    </div>
    <span className="text-slate-500">
      Respondidas: {summary.answeredCount} | Em branco: {summary.unansweredCount}
    </span>
  </div>

  {currentQuestion && (
    <QuestionCard
      question={currentQuestion}
      selectedChoice={selectedChoice}
      isAnswered={isCurrentAnswered}
      onSelectChoice={(choice, isCorrect) => recordAnswer(currentQuestion.id, choice, isCorrect)}
    />
  )}

  <div className="flex flex-wrap items-center justify-between gap-3">
    <div className="flex gap-2">
      <button
        type="button"
        onClick={goPrevious}
        disabled={currentIndex === 0}
        className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium disabled:opacity-40 cursor-pointer"
      >
        Anterior
      </button>
      <button
        type="button"
        onClick={goNext}
        disabled={currentIndex + 1 >= queue.length}
        className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium disabled:opacity-40 cursor-pointer"
      >
        {isCurrentAnswered ? 'Próxima' : 'Pular'}
      </button>
    </div>

    <button
      type="button"
      onClick={handleFinish}
      className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer"
    >
      Entregar simulado
    </button>
  </div>
</div>
);
}
