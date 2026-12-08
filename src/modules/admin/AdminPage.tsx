import { useState } from 'react';
import type { LawArticleItem, Question, QuestionReport } from '../../types';

interface AdminPageProps {
questions: Question[];
lawArticles: LawArticleItem[];
reports: QuestionReport[];
}

export function AdminPage({ questions, lawArticles, reports }: AdminPageProps) {
const [tab, setTab] = useState<'questions' | 'laws' | 'reports'>('questions');

return (
<div className="space-y-4">
  <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
    <div>
      <h2 className="text-lg font-bold text-slate-900">Painel Administrativo</h2>
      <p className="text-sm text-slate-600">
        Visão geral de questões ativas, artigos de legislação e reportes de usuários.
      </p>
    </div>

    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => setTab('questions')}
        className={`px-3.5 py-1.5 rounded-lg text-sm font-medium cursor-pointer ${
          tab === 'questions'
            ? 'bg-slate-900 text-white'
            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
        }`}
      >
        Questões ({questions.length})
      </button>
      <button
        type="button"
        onClick={() => setTab('laws')}
        className={`px-3.5 py-1.5 rounded-lg text-sm font-medium cursor-pointer ${
          tab === 'laws'
            ? 'bg-slate-900 text-white'
            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
        }`}
      >
        Artigos ({lawArticles.length})
      </button>
      <button
        type="button"
        onClick={() => setTab('reports')}
        className={`px-3.5 py-1.5 rounded-lg text-sm font-medium cursor-pointer ${
          tab === 'reports'
            ? 'bg-slate-900 text-white'
            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
        }`}
      >
        Reportes ({reports.length})
      </button>
    </div>
  </section>

  <section className="bg-white rounded-xl border border-slate-200 p-6">
    {tab === 'questions' && (
      <div className="space-y-2 text-sm">
        {questions.length === 0 ? (
          <p className="text-slate-500">Nenhuma questão cadastrada.</p>
        ) : (
          questions.slice(0, 20).map((q) => (
            <div key={q.id} className="py-2 border-b border-slate-100 flex justify-between gap-3">
              <span className="font-medium text-slate-800">{q.prompt}</span>
              <span className="text-xs text-slate-500 shrink-0">
                {q.legislation} — {q.article}
              </span>
            </div>
          ))
        )}
      </div>
    )}

    {tab === 'laws' && (
      <div className="space-y-2 text-sm">
        {lawArticles.length === 0 ? (
          <p className="text-slate-500">Nenhum artigo cadastrado.</p>
        ) : (
          lawArticles.slice(0, 20).map((art) => (
            <div key={art.id} className="py-2 border-b border-slate-100 flex justify-between gap-3">
              <span className="font-medium text-slate-800">
                {art.titulo_lei} — {art.numero_artigo}
              </span>
              <span className="text-xs text-slate-500 shrink-0">{art.materia}</span>
            </div>
          ))
        )}
      </div>
    )}

    {tab === 'reports' && (
      <div className="space-y-2 text-sm">
        {reports.length === 0 ? (
          <p className="text-slate-500">Nenhum reporte pendente.</p>
        ) : (
          reports.slice(0, 20).map((rep) => (
            <div key={rep.id} className="py-2 border-b border-slate-100 flex justify-between gap-3">
              <span className="text-slate-800">{rep.comment || rep.reason}</span>
              <span className="text-xs font-semibold text-slate-600 shrink-0">{rep.status}</span>
            </div>
          ))
        )}
      </div>
    )}
  </section>
</div>
);
}
