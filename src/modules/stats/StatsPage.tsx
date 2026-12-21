import { readClockTotals } from '../../services/clockTotals';
import { Button as DSButton, Select as DSSelect } from "../../components/ui/designSystem";
import { SectionTitle } from '../../components/ui/designSystem';
import { uiNotify } from '../../components/ui/dialogs';
import { ExportFooterPortal } from '../../components/ExportFooterPortal';
import { integratedMetrics } from '../../engines/integratedMetrics';
import { supabase } from '../../services/supabaseClient';
import { useEffect, useMemo, useState } from 'react';
import { getQuestionDifficulty } from '../../engines/performanceEngine';
import { buildProgressDiagnostic } from '../../services/screenActionsService';
import type { AttemptLogItem, Question, QuestionProgress } from '../../types';

interface StatsPageProps {
  userId: string;
  historyReady: boolean;
  questions: Question[];
  progressMap: Record<string, QuestionProgress>;
  attempts: AttemptLogItem[];
}

export function StatsPage({ userId, historyReady, questions, progressMap, attempts }: StatsPageProps) {
  const [clockRefresh,setClockRefresh] = useState(0);
  useEffect(()=>{const refresh=()=>setClockRefresh(v=>v+1);window.addEventListener('decorei:clock-updated',refresh);window.addEventListener('storage',refresh);return()=>{window.removeEventListener('decorei:clock-updated',refresh);window.removeEventListener('storage',refresh);};},[]);
  const localClockTotals=useMemo(()=>readClockTotals(userId),[userId,clockRefresh]);
  const [showDiagnostic, setShowDiagnostic] = useState(false);
  const integrated = useMemo(()=>integratedMetrics(questions,progressMap,attempts),[questions,progressMap,attempts]);
  const [remote,setRemote]=useState<{seconds:number|null; coverage:{title:string;total:number;linked:number;studied:number}[]; error:string}>({seconds:null,coverage:[],error:''});
  useEffect(()=>{let active=true;setRemote({seconds:null,coverage:[],error:''});void(async()=>{try{
    const time=await supabase.rpc('decorei_study_time_summary_v1');
    const edicts=await supabase.from('study_edicts').select('id,title').eq('user_id',userId).order('id').limit(100);
    if(edicts.error)throw edicts.error;
    const coverage=[]; const studied=new Set(questions.filter(q=>(progressMap[q.id]?.attempts??0)>0).map(q=>q.id));
    for(const e of edicts.data??[]){
      const topics=await supabase.from('study_edict_topics').select('id,parent_id').eq('user_id',userId).eq('edict_id',e.id).eq('confirmed',true).limit(1000);
      if(topics.error)throw topics.error;if((topics.data??[]).length>=1000)throw new Error('Limite de tópicos atingido; cobertura indisponível.');
      const parents=new Set((topics.data??[]).map(t=>t.parent_id));const leaves=(topics.data??[]).filter(t=>!parents.has(t.id));let linked=0,done=0;
      for(let i=0;i<leaves.length;i+=50){const batch=leaves.slice(i,i+50).map(t=>t.id);const links=await supabase.from('study_edict_question_links').select('topic_id,question_id').eq('user_id',userId).eq('confirmed',true).in('topic_id',batch).limit(1000);if(links.error)throw links.error;if((links.data??[]).length>=1000)throw new Error('Limite de vínculos atingido; cobertura indisponível.');linked+=new Set((links.data??[]).map(l=>l.topic_id)).size;done+=new Set((links.data??[]).filter(l=>studied.has(l.question_id)).map(l=>l.topic_id)).size;}
      coverage.push({title:e.title,total:leaves.length,linked,studied:done});
    }
    if(active)setRemote({seconds:!time.error&&time.data?.total_seconds!=null&&Number.isFinite(Number(time.data.total_seconds))?Number(time.data.total_seconds):null,coverage,error:time.error?.message??((edicts.data??[]).length>=100?'Lista de editais limitada a 100.':'')});
  }catch(e){if(active)setRemote({seconds:null,coverage:[],error:String((e as {message?:string}).message??e)});}})();return()=>{active=false;};},[userId,questions,progressMap]);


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

    const diagnostic = buildProgressDiagnostic(questions, progressMap, attempts);

    return {
      answeredCount,
      correctCount,
      accuracy,
      avgSeconds,
      hardCount,
      ranking: diagnostic.ranking,
    };
  }, [attempts, progressMap, questions]);

  const breakdown = useMemo(() => {
    const byId = new Map(questions.map(q => [q.id, q]));
    type Row = { label: string; total: number; correct: number; seconds: number; timed: number };
    const subjects = new Map<string, Row>();
    const articles = new Map<string, Row>();
    const add = (map: Map<string, Row>, label: string, attempt: AttemptLogItem) => {
      const row = map.get(label) ?? { label, total: 0, correct: 0, seconds: 0, timed: 0 };
      row.total++;
      if (attempt.is_correct) row.correct++;
      if (Number.isFinite(attempt.response_seconds) && attempt.response_seconds > 0) {
        row.seconds += attempt.response_seconds;
        row.timed++;
      }
      map.set(label, row);
    };
    for (const attempt of attempts) {
      const q = byId.get(attempt.question_id);
      const subject = q?.subject || 'Questão indisponível / sem matéria';
      add(subjects, subject, attempt);
      const article = attempt.article || q?.article || 'Sem artigo identificado';
      add(articles, [subject, q?.legislation, article].filter(Boolean).join(' · '), attempt);
    }
    const sort = (map: Map<string, Row>) => [...map.values()].sort((a,b) => a.correct/a.total - b.correct/b.total || b.total-a.total);
    return { subjects: sort(subjects), articles: sort(articles) };
  }, [questions, attempts]);
  const [detailMode, setDetailMode] = useState<'subjects' | 'articles'>('subjects');

  // EXP03_STATS_FOOTER_V1

  function exportStatistics(
    mode: 'subjects' | 'articles' | 'ranking'
  ) {

    const title =
      mode === 'subjects'
        ? 'Desempenho por matéria'
        : mode === 'articles'
          ? 'Desempenho por matéria, lei e artigo'
          : 'Ranking de dificuldades';

    const summary = [
      {
        title:'Disponibilidade dos dados',
        lines:[
          historyReady
            ? 'Histórico carregado.'
            : 'ATENÇÃO: histórico incompleto. Indicadores provisórios.',
          ...(remote.error ? [remote.error] : [])
        ]
      },
      {
        title:'Indicadores gerais',
        lines:[
          'Tentativas: '+metrics.answeredCount,
          'Acertos: '+metrics.correctCount,
          'Erros: '+(metrics.answeredCount-metrics.correctCount),
          'Aproveitamento: '+metrics.accuracy+'%',
          'Tempo médio geral: '+metrics.avgSeconds+'s',
          'Questões difíceis ou muito difíceis: '+metrics.hardCount
        ]
      },
      {
        title:'Métricas integradas',
        lines:[
          'Questões distintas: '+integrated.distinct+'/'+integrated.bank,
          'Dias com respostas nos últimos 7 dias: '+integrated.days+'/7',
          'Aproveitamento nos últimos 7 dias: '+(
            integrated.currentRate===null
              ? 'Não disponível'
              : integrated.currentRate+'% ('+integrated.currentCount+' respostas)'
          ),
          'Aproveitamento nos 7 dias anteriores: '+(
            integrated.previousRate===null
              ? 'Não disponível'
              : integrated.previousRate+'% ('+integrated.previousCount+' respostas)'
          ),
          'Tempo acumulado: '+(
            remote.seconds===null
              ? 'Não disponível'
              : Math.round(remote.seconds/60)+' minutos'
          ),
          'Média de resposta: '+(
            integrated.mean===null
              ? 'Não disponível'
              : integrated.mean+'s'
          ),
          'Mediana de resposta: '+(
            integrated.median===null
              ? 'Não disponível'
              : integrated.median+'s'
          ),
          'Respostas com tempo positivo: '+integrated.timed,
          'Intervalo SRS igual ou superior a 7 dias: '+integrated.interval7+'/'+integrated.scheduled,
          'O intervalo SRS não representa uma taxa de retenção comprovada.'
        ]
      }
    ];

    const details = [
      {
        title:'Cobertura dos editais',
        lines:remote.coverage.map(e=>
          e.title+
          ': '+e.linked+'/'+e.total+' tópicos com vínculo; '+
          e.studied+'/'+e.total+' com questão vinculada estudada.'
        )
      },
      {
        title:'Prioridades de revisão',
        lines:integrated.priorities.map(r=>
          r.label+': '+r.accuracy+'% — '+r.total+' respostas'
        )
      },
      {
        title:'Domínio e cobertura',
        lines:[
          'Domínio heurístico: mínimo de 5 tentativas.',
          'Alto: 80% ou mais; intermediário: 60% ou mais; inicial: abaixo de 60%.',
          ...integrated.rows.map(r=>
            r.label+': '+r.correct+'/'+r.total+
            ' acertos; '+r.seen+'/'+r.bank+
            ' estudadas; '+r.domain
          )
        ]
      }
    ];

    if(mode==='ranking'){

      summary.push({
        title:'Ranking de dificuldades',
        lines:metrics.ranking.map(({question,lapses},index)=>
          (index+1)+'. '+question.subject+
          ' — '+(question.article||question.topic||'Sem artigo identificado')+
          ' — '+lapses+' erros'
        )
      });

      details.push({
        title:'Questões com falhas registradas',
        lines:metrics.ranking.map(({question,lapses},index)=>
          [
            (index+1)+'. '+question.subject,
            'Tema: '+(question.topic||'Não informado'),
            'Referência: '+(
              [question.legislation,question.article]
                .filter(Boolean).join(' — ')||'Não informada'
            ),
            'Erros registrados: '+lapses,
            'Enunciado: '+question.prompt
          ].join('\n')
        )
      });

    }else{

      summary.push({
        title,
        lines:breakdown[mode].map(row=>
          row.label+
          ' | Respostas: '+row.total+
          ' | Acertos: '+row.correct+
          ' | Erros: '+(row.total-row.correct)+
          ' | Taxa: '+Math.round(row.correct/row.total*100)+'%'+
          ' | Tempo médio: '+(
            row.timed
              ? Math.round(row.seconds/row.timed)+'s'
              : 'Não disponível'
          )
        )
      });

      details.push({
        title:'Critérios de cálculo',
        lines:[
          'As tentativas incluem repetições.',
          'Tempos ausentes ou não positivos não entram na média detalhada.',
          'A classificação utiliza as referências disponíveis nas questões e tentativas.'
        ]
      });
    }

    details.push({
      title:'Desempenho por origem',
      lines:(
        ['ai_generated','official','unknown','manual','adapted'] as const
      ).map(origin=>{

        const ids=new Set(
          questions
            .filter(q=>(q.question_origin??'unknown')===origin)
            .map(q=>String(q.id))
        );

        const logs=attempts.filter(a=>
          ids.has(String(a.question_id))
        );

        const label={
          ai_generated:'Geradas no app',
          official:'Oficiais',
          unknown:'Origem não verificada',
          manual:'Autorais',
          adapted:'Adaptadas'
        }[origin];

        return label+
          ': '+ids.size+' questões; '+
          logs.length+' respostas; '+
          (
            logs.length
              ? Math.round(
                  100*logs.filter(a=>a.is_correct).length/logs.length
                )+'% de acertos'
              : 'Sem respostas'
          );
      })
    });

    void import('../../services/exportReport')
      .then(m=>m.printStatsReport(title,summary,details))
      .catch(error=>uiNotify(String(error), 'error'));
  }


  return (
    <div className="space-y-6">

      <ExportFooterPortal>

        <DSButton
          type="button"
          onClick={()=>exportStatistics(detailMode)}
        >
          PDF do detalhamento atual
        </DSButton>

        <DSButton
          type="button"
          onClick={()=>exportStatistics(
            detailMode==='subjects'?'articles':'subjects'
          )}
        >
          {detailMode==='subjects'
            ? 'PDF por matéria, lei e artigo'
            : 'PDF por matéria'}
        </DSButton>

        <DSButton
          type="button"
          onClick={()=>exportStatistics('ranking')}
        >
          PDF do ranking de dificuldades
        </DSButton>

      </ExportFooterPortal>

      <section className="bg-[#0b1833]/80 rounded-xl border border-sky-400/20 p-4 space-y-3">
      <SectionTitle className="font-bold">Métricas integradas</SectionTitle>
      {!historyReady&&<p role="alert">Histórico incompleto: indicadores de tentativas provisórios.</p>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[['Questões distintas',`${integrated.distinct}/${integrated.bank}`],['Dias com respostas (7 dias)',`${integrated.days}/7`],['Acertos últimos 7 dias',integrated.currentRate===null?'—':`${integrated.currentRate}% (${integrated.currentCount})`],['7 dias anteriores',integrated.previousRate===null?'—':`${integrated.previousRate}% (${integrated.previousCount})`],['Tempo de questões registrado',remote.seconds===null?'—':`${Math.round(remote.seconds/60)} min`],['Cronômetro geral medido (local)',localClockTotals===null?'—':`${Math.floor(localClockTotals.measured/60)} min`],['Histórico e ajustes do cronômetro',localClockTotals===null?'—':`${Math.floor(localClockTotals.separate/60)} min`],['Média de resposta',integrated.mean===null?'—':`${integrated.mean}s`],['Mediana de resposta',integrated.median===null?'—':`${integrated.median}s`],['Intervalo SRS ≥ 7 dias',`${integrated.interval7}/${integrated.scheduled}`]].map(([label,value])=><div key={label} className="rounded-lg border border-sky-400/20 p-3"><p className="text-xs">{label}</p><strong>{value}</strong></div>)}</div>
      <p className="text-xs opacity-80">Intervalo SRS é um indicador indireto, não taxa de retenção. Média e mediana usam {integrated.timed} respostas com tempo positivo. Dias no fuso de São Paulo.</p>
      <h3 className="font-semibold">Cobertura do edital por tópicos finais confirmados</h3>{remote.error&&<p role="alert">{remote.error}</p>}{remote.coverage.map(e=><p key={e.title}>{e.title}: {e.linked}/{e.total} com vínculo; {e.studied}/{e.total} com questão vinculada estudada.</p>)}{!remote.coverage.length&&<p>Sem cobertura disponível.</p>}
      <h3 className="font-semibold">Prioridades por menor aproveitamento</h3>{integrated.priorities.map(r=><p key={r.label}>{r.label}: {r.accuracy}% · {r.total} respostas</p>)}
      <details><summary>Domínio e cobertura por matéria e tópico</summary><p className="text-xs">Domínio heurístico: mínimo 5 tentativas; alto ≥80%, intermediário ≥60%, inicial abaixo de 60%. Cobertura refere-se ao banco confirmado.</p>{integrated.rows.map(r=><p key={r.label} className="break-words">{r.label}: {r.correct}/{r.total} acertos · {r.seen}/{r.bank} estudadas · {r.domain}</p>)}</details>
      </section>
      <section className="text-sm text-sky-100 space-y-2"><SectionTitle className="font-bold">Desempenho por origem</SectionTitle>{(['ai_generated','official','unknown','manual','adapted'] as const).map(origin=>{const ids=new Set(questions.filter(q=>(q.question_origin??'unknown')===origin).map(q=>String(q.id)));const logs=attempts.filter(a=>ids.has(String(a.question_id)));return <p key={origin}>{({ai_generated:'Geradas no app',official:'Oficiais',unknown:'Origem não verificada',manual:'Autorais',adapted:'Adaptadas'})[origin]}: {ids.size} questões · {logs.length} respostas · {logs.length?Math.round(100*logs.filter(a=>a.is_correct).length/logs.length)+'% acertos':'Sem respostas'}</p>})}</section>
      <section className="bg-[#0b1833]/80 rounded-xl border border-sky-400/20 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <SectionTitle className="text-lg font-bold text-white">
            LEX, PROGRESSO &amp; Diagnóstico de Falhas
          </SectionTitle>
          <p className="text-sm text-sky-100/85 mt-1">
            Acione LEX, PROGRESSO para resumir taxa global, total de respostas e questões com mais erros.
          </p>
        </div>
        <DSButton
          type="button"
          onClick={() => setShowDiagnostic((prev) => !prev)}
          className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 cursor-pointer"
        >
          {showDiagnostic ? 'Ocultar Diagnóstico' : 'Executar LEX, PROGRESSO'}
        </DSButton>
      </section>

      {showDiagnostic && (
        <section className="bg-[#0b1833]/80 rounded-xl border border-indigo-200 p-5 text-sm text-white space-y-2">
          <div className="font-bold text-white">Diagnóstico Analítico</div>
          <p>
            Taxa global: <strong>{metrics.accuracy}%</strong> ({metrics.correctCount} acertos em{' '}
            {metrics.answeredCount} respostas) · Tempo médio: <strong>{metrics.avgSeconds}s</strong>.
          </p>
          <p>
            Questões com falhas registradas: <strong>{metrics.ranking.length}</strong>.
          </p>
        </section>
      )}

      <section className="bg-[#0b1833]/80 rounded-xl border border-sky-400/20 p-6">
        <SectionTitle className="text-lg font-bold text-white">Desempenho</SectionTitle>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5">
          <div className="bg-[#081226]/70 rounded-lg p-3 border border-sky-400/20">
            <div className="text-xs text-sky-200/75">Aproveitamento</div>
            <div className="text-lg font-bold text-white">{metrics.accuracy}%</div>
          </div>
          <div className="bg-[#081226]/70 rounded-lg p-3 border border-sky-400/20">
            <div className="text-xs text-sky-200/75">Respostas Registradas</div>
            <div className="text-lg font-bold text-white">
              {metrics.correctCount} / {metrics.answeredCount}
            </div>
          </div>
          <div className="bg-[#081226]/70 rounded-lg p-3 border border-sky-400/20">
            <div className="text-xs text-sky-200/75">Tempo Médio</div>
            <div className="text-lg font-bold text-white">{metrics.avgSeconds}s</div>
          </div>
          <div className="bg-[#081226]/70 rounded-lg p-3 border border-sky-400/20">
            <div className="text-xs text-sky-200/75">Difíceis / Muito Difíceis</div>
            <div className="text-lg font-bold text-white">{metrics.hardCount}</div>
          </div>
        </div>
      </section>

      <section className="bg-[#0b1833]/80 rounded-xl border border-sky-400/20 p-6 space-y-3">
        <h3 className="font-semibold">Desempenho detalhado</h3>
        <DSSelect value={detailMode} onChange={e => setDetailMode(e.target.value === 'articles' ? 'articles' : 'subjects')} className="bg-slate-900 p-2">
          <option value="subjects">Por matéria</option>
          <option value="articles">Por matéria, lei e artigo</option>
        </DSSelect>
        <p className="text-sm text-slate-300">Tentativas registradas, incluindo repetições. Tempos ausentes não entram na média detalhada.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead><tr>{['Grupo','Respostas','Acertos','Erros','Taxa','Tempo médio'].map(label => <th key={label} className="p-2">{label}</th>)}</tr></thead>
            <tbody>{breakdown[detailMode].map(row => {
              const rate = Math.round(row.correct / row.total * 100);
              return <tr key={row.label} className="border-t border-sky-400/20">
                <td className="p-2">{row.label}</td><td className="p-2">{row.total}</td><td className="p-2">{row.correct}</td><td className="p-2">{row.total-row.correct}</td>
                <td className={`p-2 font-semibold ${rate >= 80 ? 'text-green-400' : rate >= 60 ? 'text-amber-300' : 'text-rose-400'}`}>{rate}%</td>
                <td className="p-2">{row.timed ? `${Math.round(row.seconds/row.timed)}s` : '—'}</td>
              </tr>;
            })}</tbody>
          </table>
          {!breakdown[detailMode].length && <p>Nenhuma tentativa registrada.</p>}
        </div>
      </section>

      <section className="bg-[#0b1833]/80 rounded-xl border border-sky-400/20 p-6 space-y-3">
        <h3 className="text-base font-semibold text-white">Ranking de Dificuldades (Mais Erradas)</h3>
        {metrics.ranking.length === 0 ? (
          <p className="text-sm text-sky-200/75">Nenhuma questão errada registrada até o momento.</p>
        ) : (
          <div>
            {metrics.ranking.map(({ question, lapses }, index) => (
              <details
                className="st-error-detail"
                key={question.id}
              >
                <summary>
                  <strong>
                    {String(index + 1).padStart(2, '0')}. {question.subject}
                  </strong>
                  <span>
                    {question.article || question.topic || 'Sem artigo identificado'}
                    {' · '}
                    {lapses} {lapses === 1 ? 'erro' : 'erros'}
                  </span>
                </summary>

                <div className="st-error-content">
                  <p className="whitespace-pre-wrap break-words">
                    {question.prompt}
                  </p>

                  <p className="st-law-ref">
                    {[question.legislation, question.article]
                      .filter(Boolean)
                      .join(' · ') || 'Referência legal não informada'}
                  </p>

                  {question.topic && (
                    <p>Tema: {question.topic}</p>
                  )}

                  <p className="mt-2">
                    Erros registrados: <strong>{lapses}</strong>
                  </p>
                </div>
              </details>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
