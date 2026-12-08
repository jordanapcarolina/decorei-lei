import { useMemo, useState } from 'react';
import type { LawArticleItem } from '../../types';

interface LawsPageProps {
lawArticles: LawArticleItem[];
}

export function LawsPage({ lawArticles }: LawsPageProps) {
const [searchTerm, setSearchTerm] = useState<string>('');
const [selectedMateria, setSelectedMateria] = useState<string>('TODAS');

const materias = useMemo(() => {
const set = new Set<string>();
lawArticles.forEach((item) => {
  if (item.materia) set.add(item.materia);
});
return ['TODAS', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'))];
}, [lawArticles]);

const filteredArticles = useMemo(() => {
const query = searchTerm.trim().toLowerCase();
return lawArticles.filter((item) => {
  const matchesMateria = selectedMateria === 'TODAS' || item.materia === selectedMateria;
  if (!matchesMateria) return false;
  if (!query) return true;
  return (
    item.titulo_lei.toLowerCase().includes(query) ||
    item.numero_artigo.toLowerCase().includes(query) ||
    item.texto_artigo.toLowerCase().includes(query)
  );
});
}, [lawArticles, searchTerm, selectedMateria]);

return (
<div className="space-y-4">
  <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
    <div>
      <h2 className="text-lg font-bold text-slate-900">Lei Seca</h2>
      <p className="text-sm text-slate-600">
        Consulte artigos cadastrados por disciplina, diploma legal, número ou termo.
      </p>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <input
        type="text"
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
        placeholder="Buscar por lei, artigo ou palavra-chave..."
        className="sm:col-span-2 border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
      />
      <select
        value={selectedMateria}
        onChange={(e) => setSelectedMateria(e.target.value)}
        className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
      >
        {materias.map((m) => (
          <option key={m} value={m}>
            {m === 'TODAS' ? 'Todas as matérias' : m}
          </option>
        ))}
      </select>
    </div>
  </section>

  <section className="space-y-3">
    {filteredArticles.length === 0 ? (
      <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-500">
        Nenhum artigo encontrado com os filtros atuais.
      </div>
    ) : (
      filteredArticles.map((art) => (
        <article key={art.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-semibold text-slate-700">{art.materia}</span>
            <span>
              {art.titulo_lei} — {art.numero_artigo}
            </span>
          </div>
          <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
            {art.texto_artigo}
          </p>
        </article>
      ))
    )}
  </section>
</div>
);
}
