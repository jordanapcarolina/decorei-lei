
import { Button as DSButton, Input as DSInput, Select as DSSelect } from "../../components/ui/designSystem";
import { SectionTitle } from '../../components/ui/designSystem';
import type { ReactNode } from 'react';
import type { Question } from '../../types';

interface Props {
  mode: 'study' | 'simulado';
  extraFilters?: ReactNode;
  origin?:string;
  setOrigin?:(value:string)=>void;
  questions: Question[];
  subjects: string[];
  selectedSubjects: string[];
  setSelectedSubjects: (subjects: string[]) => void;
  limit: number;
  setLimit: (limit: number) => void;
  limits: number[];
  sessionCount: number;
  onStart: () => void;
}

export function SessionSetup({
  mode, questions, subjects, selectedSubjects, origin="all",setOrigin,
  setSelectedSubjects, limit, setLimit,
  limits, sessionCount, onStart, extraFilters
}: Props) {
  const available = questions.filter(q =>
    selectedSubjects.length === 0 ||
    selectedSubjects.includes(q.subject)
  ).length;

  const simulated = mode === 'simulado';

  return (
    <div className="st-setup">
      <header className="st-setup-header">
        <h1>{simulated ? 'Simulados' : 'Estudar'}</h1>
        <p>
          {simulated
            ? 'Configure sua prova e acompanhe seu desempenho.'
            : 'Personalize sua sessão de questões.'}
        </p>
      </header>

      <div className="st-setup-fields">
        {setOrigin&&<section><SectionTitle>Origem</SectionTitle><DSSelect className="w-full rounded bg-slate-800 p-2 text-white" value={origin} onChange={e=>setOrigin(e.target.value)}><option value="all">Todas</option><option value="ai_generated">Geradas no app</option><option value="official">Oficiais</option><option value="unknown">Não verificadas</option><option value="manual">Autorais</option><option value="adapted">Adaptadas</option></DSSelect></section>}
        <section>
          <SectionTitle>Matérias</SectionTitle>
          <p>Escolha uma ou mais matérias para a sessão.</p>

          <div className="st-subjects">
            <label>
              <DSInput
                type="checkbox"
                checked={selectedSubjects.length === 0}
                onChange={() => setSelectedSubjects([])}
              />
              Todas as matérias
            </label>

            {subjects.map(subject => (
              <label key={subject}>
                <DSInput
                  type="checkbox"
                  checked={selectedSubjects.includes(subject)}
                  onChange={event => setSelectedSubjects(
                    event.target.checked
                      ? [...selectedSubjects, subject]
                      : selectedSubjects.filter(s => s !== subject)
                  )}
                />
                <span>{subject}</span>
                <small>
                  {questions.filter(q => q.subject === subject).length}
                </small>
              </label>
            ))}
          </div>
        </section>

        {extraFilters}
        <section>
          <SectionTitle>Quantidade de questões</SectionTitle>
          <div className="st-quantity">
            {limits.map(n => (
              <DSButton
                type="button"
                key={n}
                aria-pressed={limit === n}
                className={limit === n ? 'st-selected' : ''}
                onClick={() => setLimit(n)}
              >
                {n}
              </DSButton>
            ))}
          </div>
        </section>

        <section className="st-session-summary">
          <SectionTitle>Resumo da sessão</SectionTitle>

          <div>
            <span>Questões disponíveis</span>
            <strong>{available}</strong>
          </div>

          <div>
            <span>Quantidade solicitada</span>
            <strong>{limit}</strong>
          </div>

          <div>
            <span>Questões nesta sessão</span>
            <strong>{sessionCount}</strong>
          </div>

          <div>
            <span>Correção</span>
            <strong>
              {simulated ? 'Após finalizar' : 'Imediata'}
            </strong>
          </div>

          {available < limit && (
            <p className="st-setup-notice">
              O banco possui {available} questões com os filtros selecionados.
            </p>
          )}
        </section>

        <DSButton
          type="button"
          className="ds-primary st-start"
          disabled={sessionCount === 0}
          onClick={onStart}
        >
          {simulated ? 'Iniciar simulado' : 'Iniciar estudo'}
        </DSButton>
      </div>
    </div>
  );
}