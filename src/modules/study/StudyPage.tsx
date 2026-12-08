import { useEffect } from 'react';
import { useStudySession } from '../../hooks/useStudySession';
import { QuestionCard } from './QuestionCard';
import type { Question } from '../../types';

interface StudyPageProps {
questions: Question[];
onQuestionAnswered?: (question: Question, choice: string, isCorrect: boolean, responseSeconds: number) => void;
}

export function StudyPage({ questions, onQuestionAnswered }: StudyPageProps) {
const {
queue,
currentIndex,
currentQuestion,
selectedChoice,
isCurrentAnswered,
isFinished,
summary,
startSession,
goToIndex,
goNext,
goPrevious,
recordAnswer,
finishSession,
reopenSession,
} = useStudySession({ allowChangeAnswer: false });

useEffect(() => {
startSession(questions, 'study');
}, [questions, startSession]);

const handleSelectChoice = (choice: string, isCorrect: boolean) => {
if (!currentQuestion) return;
const rec = recordAnswer(currentQuestion.id, choice, isCorrect);
if (rec && onQuestionAnswered) {
  onQuestionAnswered(currentQuestion, choice, isCorrect, rec.responseSeconds);
}
};

if (queue.length === 0) {
return (
  <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-600">
    Nenhuma questão disponível para estudo no momento.
  </div>
);
}

if (isFinished) {
return (
  <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
    <h2 className="text-lg font-bold text-slate-900">Resumo da Sessão</h2>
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
        Voltar às questões
      </button>
      <button
        type="button"
        onClick={() => startSession(questions, 'study')}
        className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer"
      >
        Reiniciar sessão
      </button>
    </div>
  </div>
);
}

return (
<div className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-slate-200 px-4 py-3 text-sm">
    <span className="font-medium text-slate-700">
      Questão {currentIndex + 1} de {queue.length}
    </span>
    <span className="text-slate-500">
      Respondidas: {summary.answeredCount} | Em branco: {summary.unansweredCount}
    </span>
  </div>

  {currentQuestion && (
    <QuestionCard
      question={currentQuestion}
      selectedChoice={selectedChoice}
      isAnswered={isCurrentAnswered}
      onSelectChoice={handleSelectChoice}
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
      onClick={finishSession}
      className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer"
    >
      Finalizar sessão
    </button>
  </div>

  <div className="flex flex-wrap gap-1.5 pt-1">
    {queue.map((q, idx) => (
      <button
        key={q.id}
        type="button"
        onClick={() => goToIndex(idx)}
        className={`w-8 h-8 rounded-md text-xs font-semibold border cursor-pointer ${
          idx === currentIndex
            ? 'bg-slate-900 text-white border-slate-900'
            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
        }`}
      >
        {idx + 1}
      </button>
    ))}
  </div>
</div>
);
}
