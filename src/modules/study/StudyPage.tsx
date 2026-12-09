import { useEffect } from 'react';
function formatSessionTime(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${minutes}:${String(seconds).padStart(2, '0')}`;
}
import { useStudySession } from '../../hooks/useStudySession';
import { QuestionCard } from './QuestionCard';
import type { Question } from '../../types';

// __OPTION_LETTER_HELPER__
function formatOptionLetter(index: number, rawText: string): string {
  const letter = String.fromCharCode(65 + index);
  const clean = String(rawText ?? '').trim();
  if (/^[A-Ea-e]\s*[\)\.\-:]\s*/.test(clean)) {
    return clean;
  }
  return `${letter}) ${clean}`;
}
void formatOptionLetter;
function renderOptionWithLetter(index: number, rawText: string): string { return formatOptionLetter(index, rawText); } void renderOptionWithLetter;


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
elapsedSeconds,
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
  <div className="bg-[#0f1626] rounded-xl border border-sky-400/20 p-6 text-sm text-white">
    Nenhuma questão disponível para estudo no momento.
  </div>
);
}

if (isFinished) {
return (
  <div className="bg-[#0f1626] rounded-xl border border-sky-400/20 p-6 space-y-4">
    <h2 className="text-lg font-bold text-white">Resumo da Sessão</h2>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
      <div className="bg-[#131c31]/70 p-3 rounded-lg border border-sky-400/20">
        <div className="text-sky-200/75">Respondidas</div>
        <div className="font-bold text-white">
          {summary.answeredCount} / {summary.totalQuestions}
        </div>
      </div>
      <div className="bg-[#131c31]/70 p-3 rounded-lg border border-sky-400/20">
        <div className="text-sky-200/75">Em branco</div>
        <div className="font-bold text-white">{summary.unansweredCount}</div>
      </div>
      <div className="bg-[#131c31]/70 p-3 rounded-lg border border-sky-400/20">
        <div className="text-sky-200/75">Acertos</div>
        <div className="font-bold text-white">{summary.correctCount}</div>
      </div>
      <div className="bg-[#131c31]/70 p-3 rounded-lg border border-sky-400/20">
        <div className="text-sky-200/75">Aproveitamento</div>
        <div className="font-bold text-white">{summary.accuracyOnAnswered}%</div>
      </div>
    </div>
    <div className="flex gap-3">
      <button
        type="button"
        onClick={reopenSession}
        className="px-4 py-2 rounded-lg bg-sky-950/75 text-slate-100 text-sm font-medium hover:bg-sky-900/60 cursor-pointer"
      >
        Voltar às questões
      </button>
      <button
        type="button"
        onClick={() => startSession(questions, 'study')}
        className="px-4 py-2 rounded-lg bg-blue-600/25 text-blue-200 border border-blue-500/40 text-sm font-medium hover:bg-blue-500 cursor-pointer"
      >
        Reiniciar sessão
      </button>
    </div>
  </div>
);
}

return (
<div className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0f1626] rounded-xl border border-sky-400/20 px-4 py-3 text-sm">
    <span className="font-medium text-white">
      Questão {currentIndex + 1} de {queue.length}
    </span>
    <span className="text-sky-200/75">
      Tempo: {formatSessionTime(elapsedSeconds)} | Respondidas: {summary.answeredCount} | Em branco: {summary.unansweredCount}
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
        className="px-4 py-2 rounded-lg border border-sky-400/20 bg-[#0b1833]/80 text-sm font-medium disabled:opacity-40 cursor-pointer"
      >
        Anterior
      </button>
      <button
        type="button"
        onClick={goNext}
        disabled={currentIndex + 1 >= queue.length}
        className="px-4 py-2 rounded-lg border border-sky-400/20 bg-[#0b1833]/80 text-sm font-medium disabled:opacity-40 cursor-pointer"
      >
        {isCurrentAnswered ? 'Próxima' : 'Pular'}
      </button>
    </div>

    <button
      type="button"
      onClick={finishSession}
      className="px-4 py-2 rounded-lg bg-blue-600/25 text-blue-200 border border-blue-500/40 text-sm font-medium hover:bg-blue-500 cursor-pointer"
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
            ? 'bg-blue-600/25 text-blue-200 border border-blue-500/40 border-slate-900'
            : 'bg-[#0b1833]/80 text-white border-sky-400/20 hover:bg-blue-500/80'
        }`}
      >
        {idx + 1}
      </button>
    ))}
  </div>
</div>
);
}



