
import { Button as DSButton, Select as DSSelect } from "../../components/ui/designSystem";
import { useState } from 'react';
import type { Question, SessionAnswerRecord } from '../../types';
import { QuestionCard } from './QuestionCard';

interface SessionResultReviewProps {
  questions: Question[];
  answers: Record<string, SessionAnswerRecord>;
  getAnswerLetter: (question: Question, choice?: string) => string;
  getCorrectLetter: (question: Question) => string;
}

type ResultFilter = 'all' | 'correct' | 'wrong' | 'blank';

const FILTERS: { id: ResultFilter; label: string }[] = [
  { id: 'all', label: 'Todas' },
  { id: 'correct', label: 'Acertos' },
  { id: 'wrong', label: 'Erros' },
  { id: 'blank', label: 'Em branco' },
];

export function SessionResultReview({
  questions,
  answers,
  getAnswerLetter,
  getCorrectLetter,
}: SessionResultReviewProps) {
  const [filter, setFilter] = useState<ResultFilter>('all');
  const [origin, setOrigin] = useState('all');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const rows = questions.map((question, index) => ({
    question,
    index,
    answer: answers[question.id],
  }));

  const visibleRows = rows.filter(({ answer, question }) => {
    if (origin !== 'all' && (question.question_origin ?? 'unknown') !== origin) return false;
    if (filter === 'blank') return !answer;
    if (filter === 'correct') return Boolean(answer?.isCorrect);
    if (filter === 'wrong') return Boolean(answer && !answer.isCorrect);
    return true;
  });

  const selected = selectedIndex === null
    ? undefined
    : rows[selectedIndex];

  const visiblePosition = visibleRows.findIndex(
    row => row.index === selectedIndex
  );

  const move = (direction: number) => {
    const next = visibleRows[visiblePosition + direction];
    if (next) setSelectedIndex(next.index);
  };

  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h3 className="font-bold text-white">Gabarito interativo</h3>
        <p className="text-sm text-sky-200/75">
          Clique em uma questão para consultar a correção e o LEX.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map(item => (
          <DSButton
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => {
              setFilter(item.id);
              setSelectedIndex(null);
            }}
            className={`rounded-lg border px-3 py-2 text-sm font-semibold ${
              filter === item.id
                ? 'border-sky-300 bg-sky-500/30 text-white'
                : 'border-sky-400/20 bg-[#0b1833] text-sky-100'
            }`}
          >
            {item.label}
          </DSButton>
        ))}
      </div>

      <label className="flex flex-wrap items-center gap-2 text-sm text-sky-100">Origem:
<DSSelect value={origin} onChange={event => { setOrigin(event.target.value); setSelectedIndex(null); }} className="rounded px-3 py-2 bg-[#0b1833] border border-sky-400/20">
<option value="all">Todas as origens</option><option value="ai_generated">Geradas no app</option><option value="official">Oficiais</option><option value="manual">Autorais</option><option value="adapted">Adaptadas</option><option value="unknown">Não verificadas</option>
</DSSelect></label>
      {visibleRows.length === 0 && (
        <p className="text-sm text-slate-300">
          Nenhuma questão neste filtro.
        </p>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
        {visibleRows.map(({ question, index, answer }) => (
          <DSButton
            key={question.id}
            type="button"
            aria-pressed={selectedIndex === index}
            onClick={() => setSelectedIndex(
              current => current === index ? null : index
            )}
            className={`rounded-lg border px-3 py-3 text-center text-sm font-bold cursor-pointer ${
              selectedIndex === index ? 'ring-2 ring-sky-300' : ''
            } ${
              !answer
                ? 'border-sky-400/20 bg-[#0b1833]/80 text-white'
                : answer.isCorrect
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                  : 'border-rose-400/50 bg-rose-500/15 text-rose-200'
            }`}
          >
            <div>Questão {index + 1}</div>
            {question.question_origin === 'ai_generated' && <div className="text-xs text-sky-300">Gerada no app</div>}
            <div className="mt-1 text-xs">
              Sua: {answer
                ? getAnswerLetter(question, answer.choice) || '?'
                : 'Em branco'}
            </div>
            <div className="mt-1 text-xs text-emerald-300">
              Correta: {getCorrectLetter(question) || 'Pendente'}
            </div>
          </DSButton>
        ))}
      </div>

      {selected && (
        <div className="rounded-xl border border-sky-400/25 p-3 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-white">
                Correção da questão {selected.index + 1}
              </h3>
              <p className="text-xs text-sky-200/75">
                Modo de consulta. Não altera suas métricas.
              </p>
            </div>

            <DSButton
              type="button"
              onClick={() => setSelectedIndex(null)}
              className="rounded-lg border border-sky-400/30 px-3 py-2 text-sm"
            >
              Fechar
            </DSButton>
          </div>

          <QuestionCard
            key={`${selected.question.id}-${selected.index}`}
            question={selected.question}
            selectedChoice={selected.answer?.choice ?? null}
            isAnswered={Boolean(selected.answer)}
            revealCorrection={true}
            resultReview={true}
            onSelectChoice={() => {}}
            onConfirmChoice={() => {}}
          />

          <div className="flex flex-wrap justify-between gap-3">
            <DSButton
              type="button"
              disabled={visiblePosition <= 0}
              onClick={() => move(-1)}
              className="rounded-lg border border-sky-400/30 px-4 py-2 disabled:opacity-40"
            >
              Anterior
            </DSButton>

            <DSButton
              type="button"
              disabled={visiblePosition >= visibleRows.length - 1}
              onClick={() => move(1)}
              className="rounded-lg border border-sky-400/30 px-4 py-2 disabled:opacity-40"
            >
              Próxima
            </DSButton>
          </div>
        </div>
      )}
    </section>
  );
}