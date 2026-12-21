import { Select as DSSelect } from "../../components/ui/designSystem";
import { SectionTitle } from '../../components/ui/designSystem';
import { useEffect,useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import {
  loadSubjectEvolution,
  type SubjectEvolution
} from '../../services/gamificationService';

interface Props {
  userId:string;
  revision:unknown;
}

export function SubjectEvolutionPanel({
  userId,revision
}:Props) {

  const [rows,setRows] = useState<SubjectEvolution[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [filter,setFilter] = useState('all');
  const [order,setOrder] = useState('subject');

  useEffect(() => {

    let active = true;

    setRows([]);
    setLoading(true);
    setError('');

    void loadSubjectEvolution(userId)
      .then(result => {
        if (active) setRows(result);
      })
      .catch(e => {
        if (active) setError(String(e.message ?? e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {active = false;};

  },[userId,revision]);

  const visible = rows.filter(row => {

    if (filter === 'mastered') return row.mastered;
    if (filter === 'learning') {
      return row.answered >= 30 && !row.mastered;
    }
    if (filter === 'insufficient') return row.answered < 30;

    return true;

  }).sort((a,b) => {

    if (order === 'accuracy') {
      return (b.accuracy ?? -1)-(a.accuracy ?? -1);
    }

    if (order === 'coverage') return b.coverage-a.coverage;
    if (order === 'xp') return b.earnedXp-a.earnedXp;

    return a.subject.localeCompare(b.subject,'pt-BR');

  });

  const percent = (value:number|null) =>
    value === null
      ? 'Sem respostas'
      : value.toLocaleString('pt-BR',{
          maximumFractionDigits:2
        })+'%';

  if (loading) {
    return <p className="text-sm opacity-70">Carregando evolução...</p>;
  }

  if (error) {
    return <p role="alert" className="text-sm text-amber-300">{error}</p>;
  }

  return (

    <section className="space-y-3">

      <div className="rounded-xl border border-sky-400/20 bg-[#0b1833]/80 p-4">

        <SectionTitle className="font-bold">Evolução por matéria</SectionTitle>

        <p className="text-xs opacity-70 mt-1">
          Precisão baseada na última resposta de cada questão ativa.
          Domínio: 30 questões distintas e pelo menos 85% de acertos.
        </p>

        <div className="grid grid-cols-2 gap-2 mt-3">

          <div className="rounded-lg bg-[#081226] p-3">
            <p className="text-xs opacity-70">Matérias avaliadas</p>
            <p className="text-lg font-bold">{rows.length}</p>
          </div>

          <div className="rounded-lg bg-[#081226] p-3">
            <p className="text-xs opacity-70">Domínio alcançado</p>
            <p className="text-lg font-bold">
              {rows.filter(row=>row.mastered).length}
            </p>
          </div>

        </div>

        <div className="grid sm:grid-cols-2 gap-2 mt-3">

          <DSSelect
            aria-label="Filtrar evolução"
            value={filter}
            onChange={e=>setFilter(e.target.value)}
            className="rounded-lg bg-[#081226] border border-slate-600 p-2 text-sm"
          >
            <option value="all">Todas as matérias</option>
            <option value="mastered">Domínio alcançado</option>
            <option value="learning">Em desenvolvimento</option>
            <option value="insufficient">Amostra insuficiente</option>
          </DSSelect>

          <DSSelect
            aria-label="Ordenar evolução"
            value={order}
            onChange={e=>setOrder(e.target.value)}
            className="rounded-lg bg-[#081226] border border-slate-600 p-2 text-sm"
          >
            <option value="subject">Ordem alfabética</option>
            <option value="accuracy">Maior precisão</option>
            <option value="coverage">Maior cobertura</option>
            <option value="xp">Maior XP</option>
          </DSSelect>

        </div>

      </div>

      {!visible.length && (
        <p className="text-sm opacity-70">
          Nenhuma matéria corresponde aos filtros.
        </p>
      )}

      {visible.map(row => (

        <article
          key={row.subject}
          className="rounded-xl border border-sky-400/20 bg-[#0b1833]/80 p-4 space-y-3"
        >

          <div className="flex items-center justify-between gap-2">

            <h3 className="font-semibold">{row.subject}</h3>

            {row.mastered && (
              <ShieldCheck
                size={20}
                className="text-emerald-400"
                aria-label="Domínio alcançado"
              />
            )}

          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">

            {[
              ['Precisão',percent(row.accuracy)],
              ['Questões distintas',`${row.answered}/${row.bankTotal}`],
              ['XP conquistado',`${row.earnedXp} XP`],
              ['Acertos atuais',row.correct],
              ['Erros atuais',row.incorrect],
              ['Erros recuperados',row.recovered],
              ['Revisões programadas',row.scheduledReviews],
              ['Artigos lidos',row.lawReadings],
              ['Flashcards dominados',row.masteredFlashcards]
            ].map(([label,value]) => (

              <div key={label} className="rounded-lg bg-[#081226] p-2">

                <p className="text-xs opacity-70">{label}</p>

                <p className="font-semibold text-sm">{value}</p>

              </div>

            ))}

          </div>

          <div>

            <div className="flex justify-between text-xs mb-1">

              <span>Cobertura do banco</span>
              <span>{percent(row.coverage)}</span>

            </div>

            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">

              <div
                className="h-full rounded-full bg-sky-400"
                style={{
                  width:`${Math.min(100,Math.max(0,row.coverage))}%`
                }}
              />

            </div>

          </div>

          <p className="text-xs opacity-80">

            {row.mastered
              ? 'Domínio alcançado'
              : row.answered < 30
                ? `Amostra insuficiente: ${row.answered}/30 questões`
                : 'Em desenvolvimento'}

          </p>

        </article>

      ))}

      <p className="text-xs opacity-60">
        O XP histórico não é distribuído artificialmente entre matérias.
      </p>

    </section>

  );
}