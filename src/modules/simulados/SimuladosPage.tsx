import { SectionBox as DS9SectionBox, Panel as DS9Panel, MetricBox as DS9MetricBox } from "../../components/ui/designSystem";
import { Button as DSButton, Input as DSInput, Select as DSSelect } from "../../components/ui/designSystem";
import { SectionTitle } from '../../components/ui/designSystem';
import { uiNotify, uiConfirm } from '../../components/ui/dialogs';
import { ExportFooterPortal } from '../../components/ExportFooterPortal';
import { preserveHistoricalQuestionAsset } from '../../services/questionAssetsService';
import { supabase } from '../../services/supabaseClient';
import { listEdicts } from '../../services/edictPersistenceService';
import { SessionSetup } from '../study/SessionSetup';
import { SessionResultReview } from '../study/SessionResultReview';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStudySession } from '../../hooks/useStudySession';
import { QuestionCard } from '../study/QuestionCard';
import type { Question, SessionAnswerRecord } from '../../types';
import type { SessionQuestionTimeLog } from '../../hooks/useStudySession';

function formatSessionTime(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${minutes}:${String(seconds).padStart(2, '0')}`;
}

interface SimuladosPageProps {
  recoveryUserId?: string;
  questions: Question[];
  onQuestionAnswered?: (question: Question, choice: string, isCorrect: boolean, responseSeconds: number) => void;
  onSessionSubmitted?: (
    questions: Question[],
    answers: Record<string, SessionAnswerRecord>,
    mode: 'study' | 'review' | 'simulado'
  ) => void;
  onSessionFinished?: (logs: SessionQuestionTimeLog[]) => void;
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

/* CORRECTION_FEEDBACK_V1 */
function getConfirmedCorrectLetter(question: Question): string {
  const count = question.type === 'true_false'
    ? 2
    : question.payload.options?.length ?? 0;

  const index = question.payload.correctIndex;

  if (
    question.payload.answerConfirmed !== true ||
    typeof index !== 'number' ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= count
  ) return '';

  return String.fromCharCode(65 + index);
}

function getAnswerLetter(question: Question, choice?: string): string {
  // POSITIONAL_ANSWER_LETTER_V1
  if (!choice) return '';

  const choices = question.type === 'true_false'
    ? ['Verdadeiro', 'Falso']
    : question.payload.options ?? [];

  const usePositionalChoices =
    Boolean(question.payload?.visualAssets?.length) ||
    choices.some(option => !String(option ?? '').trim()) ||
    new Set(choices).size !== choices.length;

  let index = -1;

  if (usePositionalChoices) {
    const match = /^option:(0|[1-9]\d*)$/.exec(choice);

    if (match) {
      index = Number(match[1]);

      if (!Number.isSafeInteger(index) || index >= choices.length) {
        return '';
      }
    } else {
      const matches = choices
        .map((option, position) => option === choice ? position : -1)
        .filter(position => position >= 0);

      index = matches.length === 1 ? matches[0] : -1;
    }
  } else {
    index = choices.findIndex(option => option === choice);
  }

  return index >= 0 && index < choices.length
    ? String.fromCharCode(65 + index)
    : '';
}

export function SimuladosPage({
  recoveryUserId,
  questions,
  onSessionSubmitted,
  onFinishSimulado,
  onSessionFinished,
}: SimuladosPageProps) {
  const [questionLimit, setQuestionLimit] = useState<number>(10);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [origin,setOrigin]=useState("all");
  const originQuestions=useMemo(()=>questions.filter(q=>origin==="all"||(q.question_origin??"unknown")===origin),[questions,origin]);
  const [showSetup, setShowSetup] = useState(true);

  // EXP04_VISUAL_SNAPSHOT_V1
  const snapshotLock = useRef(false);
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [snapshotError, setSnapshotError] = useState('');

  const prepareHistoricalQuestions = async (
    source: Question[],
    archiveId: string
  ): Promise<Question[]> => {

    const snapshot = structuredClone(source);
    const copied = new Map<string, string>();

    for (const question of snapshot) {

      for (const asset of question.payload.visualAssets ?? []) {

        const originalPath = asset.storagePath;

        if (!originalPath) {
          throw new Error(
            'Questao ' + question.id +
            ' possui imagem sem armazenamento.'
          );
        }

        let historicalPath = copied.get(originalPath);

        if (!historicalPath) {

          historicalPath =
            await preserveHistoricalQuestionAsset(
              originalPath,
              archiveId
            );

          copied.set(originalPath, historicalPath);
        }

        asset.storagePath = historicalPath;
      }
    }

    return snapshot;
  };
  const [duration, setDuration] = useState(0);
  const [activeMeta, setActiveMeta] = useState<{minutes:number;title:string;edictId:string;allocation:{name:string;count:number;source:string}[]}|null>(null);
  const [metaWarning,setMetaWarning] = useState('');
  const [historyStatus,setHistoryStatus] = useState<'idle'|'saving'|'saved'|'error'>('idle');
  const [historyError,setHistoryError] = useState('');
  const [historyPayload,setHistoryPayload] = useState<{sessionId:string;edictId:string|null;document:Record<string,unknown>}|null>(null);
  type HistoryPayload = {sessionId:string;edictId:string|null;document:Record<string,unknown>};
  type HistoryRow = {session_id:string;edict_id:string|null;created_at:string;document:Record<string,unknown>};
  const pendingKey = recoveryUserId ? `decorei:sim-history-pending:v1:${recoveryUserId}` : '';
  const [past,setPast] = useState<HistoryRow[]>([]);
  const [pastError,setPastError] = useState('');
  const [pastOpen,setPastOpen] = useState(false);
  const [pastBusy,setPastBusy] = useState(false);
  const [selectedPast,setSelectedPast] = useState('');
  const [pending,setPending] = useState<HistoryPayload[]>([]);
  const [retryBusy,setRetryBusy] = useState(false);
  useEffect(()=>{setPast([]);setPastOpen(false);setSelectedPast('');setPending([]);if(!pendingKey)return;try{const v=JSON.parse(localStorage.getItem(pendingKey)||'[]');if(Array.isArray(v))setPending(v);}catch{setPastError('Fila local ilegível; dados originais preservados.');}},[pendingKey]);
  const loadPast = async()=>{if(!recoveryUserId)return;setPastBusy(true);setPastError('');try{const r=await supabase.from('simulation_history').select('session_id,edict_id,created_at,document').eq('user_id',recoveryUserId).order('created_at',{ascending:false}).limit(100);if(r.error)throw r.error;setPast((r.data??[]) as HistoryRow[]);}catch(e){setPastError(String((e as {message?:string}).message??e));}finally{setPastBusy(false);}};
  const queueHistory = (payload:HistoryPayload)=>{if(!pendingKey)throw new Error('Usuário não identificado');const list=JSON.parse(localStorage.getItem(pendingKey)||'[]') as HistoryPayload[];if(!Array.isArray(list))throw new Error('Fila inválida');const next=[...list.filter(x=>x.sessionId!==payload.sessionId),payload];localStorage.setItem(pendingKey,JSON.stringify(next));setPending(next);};
  const clearPending = (id:string)=>{if(!pendingKey)return;try{const list=JSON.parse(localStorage.getItem(pendingKey)||'[]') as HistoryPayload[];const next=list.filter(x=>x.sessionId!==id);localStorage.setItem(pendingKey,JSON.stringify(next));setPending(next);}catch{setPastError('Não foi possível atualizar a fila local.');}};
  const score = (r:HistoryRow)=>{const v=r.document.summary as {accuracy_on_total?:number}|undefined;return typeof v?.accuracy_on_total==='number'?v.accuracy_on_total:null;};
  const subjectRows = (r:HistoryRow)=>Array.isArray(r.document.subject_results)?r.document.subject_results as {name:string;total:number;correct:number;wrong:number;blank:number}[]:[];
  const chosenPast=past.find(r=>r.session_id===selectedPast);
  const comparable=chosenPast?past.filter(r=>r.edict_id===chosenPast.edict_id&&r.session_id!==chosenPast.session_id&&r.created_at<chosenPast.created_at)[0]:undefined;
  const metaKey = recoveryUserId ? `decorei:simulado-meta:v1:${recoveryUserId}` : '';


  const availableSubjects = useMemo(
    () => Array.from(new Set(questions.map((question) => question.subject).filter(Boolean))).sort(),
    [questions]
  );

  const [edicts,setEdicts]=useState<{id:string;title:string}[]>([]);
  const [edictId,setEdictId]=useState('');
  const [plan,setPlan]=useState<{id:string;weights:Record<string,number>;sources:Record<string,unknown>;links:Record<string,string[]>}|null>(null);
  const [planError,setPlanError]=useState('');
  useEffect(()=>{let active=true;setEdicts([]);setEdictId('');if(recoveryUserId)void listEdicts(recoveryUserId).then(rows=>{if(active)setEdicts(rows);}).catch(e=>{if(active)setPlanError(String(e));});return()=>{active=false;};},[recoveryUserId]);
  useEffect(()=>{let active=true;setPlan(null);setPlanError('');if(!edictId||!recoveryUserId)return;
    void (async()=>{
      const {data,error}=await supabase.from('edict_planning_settings').select('subject_weights,weight_sources').eq('user_id',recoveryUserId).eq('edict_id',edictId).single();
      if(error)throw error;
      const weights:Record<string,number>={};for(const [name,value] of Object.entries(data.subject_weights??{})){if(typeof value!=='number'||!Number.isFinite(value)||value<0)throw new Error('Peso inválido');if(value>0)weights[name]=value;}
      if(!Object.keys(weights).length)throw new Error('Sem pesos positivos salvos');
      const topics: {id:string;subject_name:string}[]=[];
      for(let offset=0;;offset+=500){const r=await supabase.from('study_edict_topics').select('id,subject_name').eq('user_id',recoveryUserId).eq('edict_id',edictId).eq('confirmed',true).order('id').range(offset,offset+499);if(r.error)throw r.error;topics.push(...(r.data??[]));if((r.data??[]).length<500)break;if(offset>=10000)throw new Error('Limite de tópicos excedido');}
      const links:Record<string,string[]>={};const names=new Map(topics.map(t=>[t.id,t.subject_name]));
      for(let i=0;i<topics.length;i+=100){for(let offset=0;;offset+=500){const r=await supabase.from('study_edict_question_links').select('id,topic_id,question_id').eq('user_id',recoveryUserId).eq('confirmed',true).in('topic_id',topics.slice(i,i+100).map(t=>t.id)).order('id').range(offset,offset+499);if(r.error)throw r.error;for(const row of r.data??[]){const name=names.get(row.topic_id);if(name)(links[name]??=[]).push(row.question_id);}if((r.data??[]).length<500)break;if(offset>=20000)throw new Error('Limite de vínculos excedido');}}
      if(active)setPlan({id:edictId,weights,sources:data.weight_sources??{},links});
    })().catch(e=>{if(active)setPlanError(String(e?.message??e));});return()=>{active=false;};
  },[edictId,recoveryUserId]);
  const allocation=useMemo(()=>{if(!plan||plan.id!==edictId)return [];const entries=Object.entries(plan.weights);const total=entries.reduce((a,[,w])=>a+w,0);const rows=entries.map(([name,w])=>{const exact=questionLimit*w/total;return {name,count:Math.floor(exact),fraction:exact-Math.floor(exact)};});let remaining=questionLimit-rows.reduce((a,r)=>a+r.count,0);for(const r of [...rows].sort((a,b)=>b.fraction-a.fraction||a.name.localeCompare(b.name)))if(remaining-->0)r.count++;return rows.map(r=>{const ids=new Set(plan.links[r.name]??[]);const candidates=originQuestions.filter(q=>q.subject===r.name&&ids.has(q.id));return {...r,candidates};});},[plan,edictId,questionLimit,originQuestions]);
  const shortage=allocation.some(r=>r.candidates.length<r.count);
  const pool = useMemo(() => {
    if(edictId)return shortage?[]:allocation.flatMap(r=>r.candidates.slice(0,r.count));
    const filtered = selectedSubjects.length === 0
      ? originQuestions
      : originQuestions.filter((question) => selectedSubjects.includes(question.subject));

    return filtered.slice(0, Math.max(1, questionLimit));
  }, [originQuestions, selectedSubjects, questionLimit, edictId, allocation, shortage]);

  const {
    queue,
    currentIndex,
    currentQuestion,
    selectedChoice,
    isCurrentAnswered,
    isFinished,
    summary,
    answersByQuestionId,
    elapsedSeconds,
    startSession,
    goNext,
    goPrevious,
    selectDraftChoice,
    clearDraftChoice,
    recordAnswer,
    finishSession,
    resumeRecovery,
    exportSessionState,
    recoveryError,
  } = useStudySession({
    allowChangeAnswer: true,
    recoveryUserId,
    recoveryScope: 'simulado',
  });

  // EDT28_SIMULADO_RECOVERY_V1
  // EXP04_RECOVERY_META_V1

  const recoveredSessionRef = useRef('');

  useEffect(() => {
    if (!recoveryUserId || queue.length > 0) return;
    resumeRecovery();
  }, [
    recoveryUserId,
    queue.length,
    resumeRecovery,
  ]);

  useEffect(() => {
    if (!queue.length || isFinished) return;

    const snapshot = exportSessionState();

    if (snapshot.mode !== 'simulado') return;

    if (recoveredSessionRef.current === snapshot.sessionId) {
      return;
    }

    recoveredSessionRef.current = snapshot.sessionId;

    setShowSetup(false);

    if (snapshot.metadata) {
      setActiveMeta(snapshot.metadata);
      setMetaWarning('');
      return;
    }

    // Compatibilidade com sessoes antigas.
    try {
      const saved = metaKey
        ? JSON.parse(localStorage.getItem(metaKey) ?? 'null')
        : null;

      if (
        saved &&
        saved.sessionId === snapshot.sessionId &&
        Number.isInteger(saved.minutes) &&
        saved.minutes >= 0 &&
        saved.minutes <= 600 &&
        typeof saved.title === 'string' &&
        typeof saved.edictId === 'string' &&
        Array.isArray(saved.allocation) &&
        saved.allocation.every(
          (r: {
            name?: unknown;
            count?: unknown;
            source?: unknown;
          }) =>
            r &&
            typeof r.name === 'string' &&
            typeof r.count === 'number' &&
            typeof r.source === 'string'
        )
      ) {
        setActiveMeta(saved);
        setMetaWarning('');
      } else {
        setActiveMeta(null);
        setMetaWarning(
          'Sessão antiga recuperada sem metadados de duração e edital.'
        );
      }
    } catch {
      setActiveMeta(null);
      setMetaWarning(
        'Metadados antigos indisponíveis neste dispositivo.'
      );
    }
  }, [
    queue.length,
    isFinished,
    exportSessionState,
    metaKey,
  ]);

  if (recoveryError) {
    console.warn(recoveryError);
  }

  const handleStart = async () => {
    if (pool.length === 0 || (edictId && (shortage || pool.length !== questionLimit))) return;

    const meta = {minutes:duration,title:edicts.find(e=>e.id===edictId)?.title ?? 'Simulado livre',edictId,allocation:allocation.map(r=>({name:r.name,count:r.count,source:String(plan?.sources[r.name]??'não informada')}))};
    if (snapshotLock.current) return;

    snapshotLock.current = true;
    setSnapshotBusy(true);
    setSnapshotError('');

    try {

      const archiveId = crypto.randomUUID();

      const preservedQuestions =
        await prepareHistoricalQuestions(
          pool,
          archiveId
        );

      startSession(preservedQuestions, 'simulado', {
        sessionId: archiveId,
        metadata: meta,
      });

    } catch (error) {

      setSnapshotError(
        'Nao foi possivel preservar o simulado: ' +
        (error instanceof Error
          ? error.message
          : String(error))
      );

      return;

    } finally {

      snapshotLock.current = false;
      setSnapshotBusy(false);
    }
    setActiveMeta(meta);
    setMetaWarning('');
    try { if(metaKey) localStorage.setItem(metaKey,JSON.stringify({...meta,sessionId:exportSessionState().sessionId})); }
    catch { setMetaWarning('Não foi possível salvar a duração e os dados do edital neste dispositivo.'); }
    setShowSetup(false);
  };

  const handleSkipQuestion = () => {
    if (!currentQuestion || isFinished) return;

    if (!isCurrentAnswered) {
      clearDraftChoice(currentQuestion.id);
    }

    if (currentIndex + 1 < queue.length) {
      goNext();
    }
  };

  const persistSimulationHistory = async (payload: {sessionId:string;edictId:string|null;document:Record<string,unknown>}) => {
    if (!recoveryUserId) {
      setHistoryStatus('error');
      setHistoryError('Usuário não identificado. O resultado permanece disponível nesta tela, mas não foi sincronizado.');
      return;
    }

    setHistoryStatus('saving');
    setHistoryError('');
    try { queueHistory(payload); } catch { setPastError('Falha ao gravar fila local; mantenha a tela aberta até sincronizar.'); }
    let error: {code?:string;message?:string}|null = null;
    try {
      const result = await supabase.from('simulation_history').insert({
        user_id: recoveryUserId,
        session_id: payload.sessionId,
        edict_id: payload.edictId,
        document: payload.document,
      });
      error = result.error;
    } catch (cause) {
      setHistoryStatus('error');
      setHistoryError(cause instanceof Error ? cause.message : 'Falha inesperada ao salvar o histórico.');
      return;
    }

    if (error) {
      if (error.code === '23505') {
        const existing = await supabase.from('simulation_history')
          .select('session_id')
          .eq('user_id', recoveryUserId)
          .eq('session_id', payload.sessionId)
          .maybeSingle();
        if (!existing.error && existing.data?.session_id === payload.sessionId) {
          clearPending(payload.sessionId);
    setHistoryStatus('saved');
          setHistoryError('');
          return;
        }
      }
      setHistoryStatus('error');
      setHistoryError(error.message || 'Não foi possível salvar o histórico na nuvem.');
      return;
    }

    clearPending(payload.sessionId);
    setHistoryStatus('saved');
    setHistoryError('');
  };

  const handleFinish = async () => {
    if (isFinished) return;

    if (!await uiConfirm(`Entregar simulado com ${summary.unansweredCount} questão(ões) em branco?`)) return;
    const logs = finishSession();
    const sessionId = exportSessionState().sessionId;
    const bySubject = new Map<string, {name:string;total:number;correct:number;wrong:number;blank:number}>();
    for (const question of queue) {
      const name = question.subject || 'Sem matéria';
      const row = bySubject.get(name) ?? {name,total:0,correct:0,wrong:0,blank:0};
      row.total++;
      const answer = answersByQuestionId[question.id];
      if (!answer) row.blank++;
      else if (answer.isCorrect) row.correct++;
      else row.wrong++;
      bySubject.set(name,row);
    }
    const subjectResults = Array.from(bySubject.values());
    const document: Record<string,unknown> = {
      schema_version: 2,
      title: activeMeta?.title ?? 'Simulado livre',
      duration_configured_minutes: activeMeta?.minutes ?? 0,
      elapsed_seconds: summary.totalElapsedSeconds,
      summary: {
        total_questions: summary.totalQuestions,
        answered_count: summary.answeredCount,
        unanswered_count: summary.unansweredCount,
        correct_count: summary.correctCount,
        wrong_count: summary.wrongCount,
        accuracy_on_answered: summary.accuracyOnAnswered,
        accuracy_on_total: summary.totalQuestions ? Number((100 * summary.correctCount / summary.totalQuestions).toFixed(2)) : 0,
      },
      subject_results: subjectResults,
      allocation: activeMeta?.allocation ?? [],
      questions: queue.map(question => {
        const answer = answersByQuestionId[question.id];
        return {
          question_id: String(question.id),
          // EXP04_QUESTION_SNAPSHOT_V1
          question_snapshot: structuredClone(question),
          subject: question.subject || 'Sem matéria',
          answered: Boolean(answer),
          choice: answer?.choice ?? null,
          is_correct: answer ? answer.isCorrect : null,
        };
      }),
    };
    const payload = { sessionId, edictId: activeMeta?.edictId || null, document };
    setHistoryPayload(payload);
    void persistSimulationHistory(payload);

    onSessionSubmitted?.(queue, answersByQuestionId, 'simulado');
    onSessionFinished?.(logs);
    onFinishSimulado?.(summary);
  };

  const historyPanel = <DS9SectionBox className="ds-panel space-y-3 p-3">
    <DSButton type="button" className="ds-primary" onClick={()=>{setPastOpen(!pastOpen);if(!pastOpen)void loadPast();}}>Histórico dos simulados</DSButton>
    {pending.length>0&&<div><p>{pending.length} resultado(s) aguardando sincronização neste dispositivo.</p><DSButton type="button" disabled={retryBusy} onClick={async()=>{setRetryBusy(true);try{for(const item of pending)await persistSimulationHistory(item);await loadPast();}finally{setRetryBusy(false);}}}>Sincronizar pendentes</DSButton></div>}
    {pastError&&<p role="alert">{pastError}</p>}
    {pastOpen&&<><DSButton type="button" disabled={pastBusy} onClick={()=>void loadPast()}>Atualizar histórico</DSButton><p>Até 100 registros recentes. Nota proporcional, não oficial.</p>{pastBusy&&<p>Consultando...</p>}{!pastBusy&&!past.length&&<p>Nenhum resultado disponível.</p>}
    {past.map(r=><DSButton type="button" key={r.session_id} className="block w-full text-left rounded border border-sky-400/20 p-2" onClick={()=>setSelectedPast(r.session_id)}>{String(r.document.title??'Simulado')} — {new Date(r.created_at).toLocaleString('pt-BR')} — {score(r)??'N/D'}%</DSButton>)}
    {chosenPast&&<div className="space-y-2"><h3>{String(chosenPast.document.title??'Simulado')}</h3><p>Tempo ativo: {formatSessionTime(Number(chosenPast.document.elapsed_seconds)||0)}</p><p>Nota proporcional: {score(chosenPast)??'N/D'}%</p>{comparable&&score(comparable)!==null&&score(chosenPast)!==null&&<p>Variação frente ao registro anterior do mesmo edital (ou livre): {(score(chosenPast)!-score(comparable)!).toFixed(2)} pontos percentuais. Provas podem ter dificuldade distinta.</p>}{subjectRows(chosenPast).map(r=>{const prev=comparable&&subjectRows(comparable).find(x=>x.name===r.name);return <p key={r.name}>{r.name}: {r.correct}/{r.total} certas; {r.wrong} erradas; {r.blank} em branco{prev&&prev.total>0&&r.total>0&&` — variação ${(100*r.correct/r.total-100*prev.correct/prev.total).toFixed(2)} p.p.`}</p>;})}<details><summary>Respostas registradas</summary>{Array.isArray(chosenPast.document.questions)&&chosenPast.document.questions.map((q:{question_id:string;subject:string;choice:unknown;answered:boolean;is_correct:boolean|null},i:number)=><p key={i}>{i+1}. {q.subject} — {q.answered?(q.is_correct?'Certa':'Errada'):'Em branco'} — {q.answered?String(q.choice??'') : ''} (ID: {q.question_id})</p>)}</details><DSButton type="button" onClick={()=>{const text=JSON.stringify({title:chosenPast.document.title,summary:chosenPast.document.summary,subject_results:chosenPast.document.subject_results},null,2);void navigator.clipboard.writeText(text).then(()=>setPastError('Resumo copiado para uso no LEX.')).catch(()=>setPastError('Não foi possível copiar.'));}}>Copiar resumo para o LEX</DSButton></div>}</>}
  </DS9SectionBox>;
  if (showSetup) {
    return (
      <div className="space-y-4">{historyPanel}<SessionSetup
        mode="simulado"
        questions={originQuestions}
        origin={origin}
        setOrigin={setOrigin}
        subjects={availableSubjects}
        selectedSubjects={selectedSubjects}
        setSelectedSubjects={setSelectedSubjects}
        limit={questionLimit}
        setLimit={setQuestionLimit}
        limits={[5, 10, 20, 30, 50, 70, 100]}
        extraFilters={<section className="space-y-2">
          {/* EXP03_SIM_EXPORT_V1 */}

          {snapshotBusy && (
            <p role="status" className="text-sky-200">
              Preservando as questoes e imagens do simulado...
            </p>
          )}

          {snapshotError && (
            <p role="alert" className="text-red-400">
              {snapshotError}
            </p>
          )}
          <ExportFooterPortal>
            <DSButton
              type="button"
              className="inline-flex w-auto items-center rounded-md border border-slate-500/25 px-2.5 py-1 text-xs font-normal text-slate-300 hover:bg-white/5 disabled:opacity-40"
              disabled={pool.length === 0}
              onClick={() => {
                void import('../../services/exportReport')
                  .then(m => m.printQuestions(pool, true))
                  .catch(e => uiNotify(String(e), 'error'));
              }}
            >
              PDF das questões selecionadas
            </DSButton>
          </ExportFooterPortal>
          <label className="block">Duração configurada (minutos; 0 = sem limite)<DSInput className="w-full rounded bg-slate-800 p-2 text-white" type="number" min={0} max={600} step={1} value={duration} onChange={e=>setDuration(Math.max(0,Math.min(600,Math.floor(Number(e.target.value)||0))))}/></label><p>Tempo ativo de estudo; não equivale automaticamente à duração oficial.</p><SectionTitle>Distribuição por edital</SectionTitle><DSSelect className="w-full rounded bg-slate-800 p-2 text-white" value={edictId} onChange={e=>{setEdictId(e.target.value);setSelectedSubjects([]);}}><option value="">Simulado livre</option>{edicts.map(e=><option key={e.id} value={e.id}>{e.title}</option>)}</DSSelect>{planError&&<p role="alert">{planError}</p>}{edictId&&<><p>Os pesos salvos substituem a seleção manual de matérias. Apenas questões vinculadas e confirmadas; distribuição proporcional, não garantia de composição oficial.</p>{!plan&&!planError&&<p>Consultando edital...</p>}{allocation.map(r=><p key={r.name}>{r.name}: {r.count} solicitadas / {r.candidates.length} disponíveis — {String(plan?.sources[r.name]??'origem não informada')}</p>)}{shortage&&<p role="alert">Banco insuficiente. Reduza a quantidade ou altere a origem. Não haverá substituição automática.</p>}</>}</section>}
        sessionCount={pool.length}
        onStart={() => { if (!snapshotBusy) void handleStart(); }}
      /></div>
    );
  }
  if (isFinished) {
    const bySubject = new Map<string, {name:string; total:number; correct:number; wrong:number; blank:number}>();
    for (const question of queue) {
      const name = question.subject || 'Sem matéria';
      const row = bySubject.get(name) ?? {name,total:0,correct:0,wrong:0,blank:0};
      row.total++;
      const answer = answersByQuestionId[question.id];
      if (!answer) row.blank++;
      else if (answer.isCorrect) row.correct++;
      else row.wrong++;
      bySubject.set(name,row);
    }
    const rows = Array.from(bySubject.values()).sort((a,b)=>a.correct/a.total-b.correct/b.total || b.total-a.total || a.name.localeCompare(b.name));
    return (
      <DS9Panel className="ds-page ds-panel space-y-6">
        <SectionTitle className="text-lg font-bold text-white">Resultado do Simulado</SectionTitle>{historyPanel}
        <section className="rounded-lg border border-sky-400/20 bg-[#0f1626] p-3 text-sm" aria-live="polite">
          {historyStatus === 'saving' && <p>Salvando histórico na nuvem...</p>}
          {historyStatus === 'saved' && <p className="text-emerald-300">Histórico salvo na nuvem. Este simulado já está registrado.</p>}
          {historyStatus === 'idle' && <p>Preparando salvamento do histórico...</p>}
          {historyStatus === 'error' && <div className="space-y-2"><p role="alert">Histórico não sincronizado: {historyError}</p><DSButton type="button" className="ds-primary" disabled={!historyPayload} onClick={() => historyPayload && void persistSimulationHistory(historyPayload)}>Tentar salvar novamente</DSButton></div>}
        </section>
        {activeMeta&&<p>{activeMeta.title} — {activeMeta.minutes ? `${activeMeta.minutes} min configurados` : 'Sem limite de duração'}</p>}
        {activeMeta?.allocation.map(r=><p key={r.name}>{r.name}: {r.count} previstas — {r.source}</p>)}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 text-sm">
          <DS9MetricBox className="ds-metric">
            <div className="text-sky-200/75">Respondidas</div>
            <div className="ds-metric-value text-white">
              {summary.answeredCount} / {summary.totalQuestions}
            </div>
          </DS9MetricBox>

          <DS9MetricBox className="ds-metric">
            <div className="text-sky-200/75">Em branco</div>
            <div className="ds-metric-value text-white">{summary.unansweredCount}</div>
          </DS9MetricBox>

          <DS9MetricBox className="ds-metric">
            <div className="text-sky-200/75">Acertos</div>
            <div className="ds-metric-value text-white">{summary.correctCount}</div>
          </DS9MetricBox>

          <DS9MetricBox className="ds-metric">
            <div className="text-sky-200/75">Aproveitamento</div>
            <div className="ds-metric-value text-white">{summary.accuracyOnAnswered}%</div>
          </DS9MetricBox>
        </div>

        <p className="text-sm">Acertos sobre a prova inteira: {summary.totalQuestions ? (100*summary.correctCount/summary.totalQuestions).toFixed(1) : 0}%</p>
        <section className="space-y-3">
          <h3 className="font-semibold">Desempenho por matéria</h3>
          <p className="text-sm">Nota proporcional de 0 a 100: {summary.totalQuestions ? (100*summary.correctCount/summary.totalQuestions).toFixed(2) : '—'}. Cada questão vale igualmente neste cálculo; não representa nota oficial do concurso.</p>
          <p className="text-sm">Erradas: {summary.wrongCount} | Em branco: {summary.unansweredCount}. Matérias ordenadas pelo menor percentual de acertos sobre o total.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead><tr><th scope="col" className="p-2">Matéria</th><th scope="col" className="p-2">Total</th><th scope="col" className="p-2">Certas</th><th scope="col" className="p-2">Erradas</th><th scope="col" className="p-2">Em branco</th><th scope="col" className="p-2">Acertos/total</th></tr></thead>
              <tbody>{rows.map(row=><tr key={row.name} className="border-t border-sky-400/20"><th scope="row" className="p-2 font-medium">{row.name}</th><td className="p-2">{row.total}</td><td className="p-2">{row.correct}</td><td className="p-2">{row.wrong}</td><td className="p-2">{row.blank}</td><td className="p-2">{(100*row.correct/row.total).toFixed(1)}%</td></tr>)}</tbody>
            </table>
          </div>
          {rows.some(row=>row.correct<row.total)&&<p className="text-sm">Prioridade sugerida neste simulado: {rows.filter(row=>row.correct<row.total).slice(0,3).map(row=>row.name).join(', ')}. A classificação não mede domínio histórico.</p>}
        </section>
        <SessionResultReview
          questions={queue}
          answers={answersByQuestionId}
          getAnswerLetter={getAnswerLetter}
          getCorrectLetter={getConfirmedCorrectLetter}
        />

        <DSButton
          type="button"
          onClick={() => setShowSetup(true)}
          className="ds-primary"
        >
          Novo simulado
        </DSButton>
      </DS9Panel>
    );
  }

  return (
    <div className="ds-page space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0f1626] rounded-xl border border-sky-400/20 px-4 py-3 text-sm">
        <span className="font-semibold text-white">
          Questão {currentIndex + 1} de {queue.length}
        </span>

        <span className="text-sky-200/75">
          Tempo: {formatSessionTime(elapsedSeconds)} | Respondidas: {summary.answeredCount} | Em branco: {summary.unansweredCount}
        </span>
      </div>

      {metaWarning&&<p role="alert">{metaWarning}</p>}
      {activeMeta&&<p>{activeMeta.title}{activeMeta.minutes>0&&<> — Tempo restante: {formatSessionTime(Math.max(0,activeMeta.minutes*60-elapsedSeconds))}</>}</p>}
      {activeMeta&&activeMeta.minutes>0&&elapsedSeconds>=activeMeta.minutes*60&&<p role="alert" className="text-amber-300">Tempo configurado encerrado. Entregue o simulado. A entrega não é automática.</p>}
      {currentQuestion && (
        <QuestionCard
          question={currentQuestion}
          selectedChoice={selectedChoice}
          isAnswered={isCurrentAnswered}
          revealCorrection={false}
          onSelectChoice={(choice) => {
            selectDraftChoice(currentQuestion.id, choice);
          }}
          onConfirmChoice={(choice, isCorrect) => {
            recordAnswer(currentQuestion.id, choice, isCorrect);
          }}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <DSButton
            type="button"
            onClick={goPrevious}
            disabled={currentIndex === 0}
            className="px-4 py-2 rounded-lg border border-sky-400/20 bg-[#0b1833]/80 text-sm font-medium disabled:opacity-40 cursor-pointer"
          >
            Anterior
          </DSButton>

          <DSButton
            type="button"
            onClick={handleSkipQuestion} title="Avancar sem confirmar uma resposta"
            disabled={isCurrentAnswered && currentIndex + 1 >= queue.length}
            className="px-4 py-2 rounded-lg border border-sky-400/20 bg-[#0b1833]/80 text-sm font-medium disabled:opacity-40 cursor-pointer"
          >
            {isCurrentAnswered ? 'Próxima' : currentIndex + 1 >= queue.length ? 'Deixar em branco' : 'Pular questão'}
          </DSButton>
        </div>

        <DSButton
          type="button"
          onClick={handleFinish}
          className="ds-primary"
        >
          Entregar simulado
        </DSButton>
      </div>
    </div>
  );
}