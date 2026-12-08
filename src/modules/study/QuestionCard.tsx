import type { Question } from '../../types';

interface QuestionCardProps {
question: Question;
selectedChoice: string | null;
isAnswered: boolean;
onSelectChoice: (choice: string, isCorrect: boolean) => void;
}

function evaluateChoice(question: Question, choice: string): boolean {
if (question.type === 'true_false') {
const expected = question.payload.isTrue ? 'Verdadeiro' : 'Falso';
return choice === expected;
}
if (question.type === 'fill_blank') {
const expected = (question.payload.blankAnswer || '').trim().toLowerCase();
return choice.trim().toLowerCase() === expected;
}
if (question.type === 'spot_error') {
const expected = (question.payload.wrongWord || '').trim().toLowerCase();
return choice.trim().toLowerCase() === expected;
}
const options = question.payload.options || [];
return options[0] === choice;
}

export function QuestionCard({
question,
selectedChoice,
isAnswered,
onSelectChoice,
}: QuestionCardProps) {
const choices =
question.type === 'true_false'
  ? ['Verdadeiro', 'Falso']
  : question.payload.options && question.payload.options.length > 0
    ? question.payload.options
    : ['Alternativa A', 'Alternativa B', 'Alternativa C', 'Alternativa D'];

const isCorrect = selectedChoice ? evaluateChoice(question, selectedChoice) : false;

return (
<article className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
    <span className="font-semibold text-slate-700">{question.subject}</span>
    <span>
      {question.legislation} — {question.article}
    </span>
  </div>

  <p className="text-base font-medium text-slate-900 leading-relaxed">{question.prompt}</p>

  <div className="space-y-2">
    {choices.map((choice) => {
      const picked = selectedChoice === choice;
      return (
        <button
          key={choice}
          type="button"
          onClick={() => onSelectChoice(choice, evaluateChoice(question, choice))}
          className={`w-full text-left px-4 py-2.5 rounded-lg border text-sm transition-colors cursor-pointer ${
            picked
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
          }`}
        >
          {choice}
        </button>
      );
    })}
  </div>

  {isAnswered && (
    <div
      className={`rounded-lg p-4 text-sm border ${
        isCorrect
          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
          : 'bg-rose-50 border-rose-200 text-rose-900'
      }`}
    >
      <div className="font-semibold">
        {isCorrect ? 'Resposta correta' : 'Resposta incorreta'}
      </div>
      {question.explanation && <p className="mt-1">{question.explanation}</p>}
      <p className="mt-2 text-xs opacity-90">{question.full_text}</p>
    </div>
  )}
</article>
);
}
