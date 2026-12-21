import { Panel as DS9Panel, MetricBox as DS9MetricBox } from "../../components/ui/designSystem";
import { Button as DSButton, Input as DSInput, Select as DSSelect } from "../../components/ui/designSystem";
import { SectionTitle } from '../../components/ui/designSystem';
import { uiConfirm } from '../../components/ui/dialogs';
import { uiNotify } from '../../components/ui/dialogs';
import { ExportFooterPortal } from '../../components/ExportFooterPortal';
import { supabase } from '../../services/supabaseClient';
import { SessionSetup } from './SessionSetup';
import { SessionResultReview } from './SessionResultReview';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStudySession } from '../../hooks/useStudySession';
import { QuestionCard } from './QuestionCard';
import type { Question, SessionAnswerRecord, AttemptLogItem } from '../../types';
import type { SessionMode, SessionQuestionTimeLog } from '../../hooks/useStudySession';

function formatSessionTime(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${minutes}:${String(seconds).padStart(2, '0')}`;
}

interface StudyPageProps {
  recoveryUserId?: string;
  attempts?: AttemptLogItem[];
  historyReady?: boolean;
  sessionMode?: SessionMode;
  onReturnToReview?: () => Promise<void>;
  directedSession?: boolean;
  questions: Question[];
  onQuestionAnswered?: (question: Question, choice: string, isCorrect: boolean, responseSeconds: number) => void;
  onSessionSubmitted?: (
    questions: Question[],
    answers: Record<string, SessionAnswerRecord>,
    mode: 'study' | 'review' | 'simulado'
  ) => void;
  onSessionFinished?: (logs: SessionQuestionTimeLog[]) => void;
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

export function StudyPage({
  recoveryUserId,
  attempts = [],
  historyReady = false,
  questions,
  sessionMode = 'study',
  directedSession = false,
  onReturnToReview,
  onSessionSubmitted,
  onSessionFinished,
}: StudyPageProps) {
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
    goToIndex,
    goNext,
    goPrevious,
    selectDraftChoice,
    recordAnswer,
    finishSession,
    resumeRecovery,
    recoveryError,
  } = useStudySession({
    allowChangeAnswer: true,
    recoveryUserId,
    recoveryScope: sessionMode,
  });

  const [showSetup, setShowSetup] = useState(sessionMode === 'study' && !directedSession);
  const [returningToReview, setReturningToReview] = useState(false);
  const [questionLimit, setQuestionLimit] = useState(10);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [origin,setOrigin]=useState("all");
  const originQuestions=useMemo(()=>questions.filter(q=>origin==="all"||(q.question_origin??"unknown")===origin),[questions,origin]);

  const availableSubjects = useMemo(
    () => Array.from(new Set(questions.map(q => q.subject).filter(Boolean))).sort(),
    [questions]
  );

  // STD01_FILTERS_V1
  const [filters, setFilters] = useState<Record<string,string>>({});
  const fields = [
    { key: 'topic', label: 'Assunto', get: (q: Question) => q.topic || q.payload.legalClassification?.topic || '' },
    { key: 'subtopic', label: 'Subtópico', get: (q: Question) => q.subtopic || q.payload.legalClassification?.subtopic || '' },
    { key: 'law', label: 'Legislação', get: (q: Question) => q.legislation || '' },
    { key: 'article', label: 'Artigo', get: (q: Question) => q.article || '' },
    { key: 'board', label: 'Banca', get: (q: Question) => q.exam_board || q.banca || q.payload.legalClassification?.examBoard || '' },
    { key: 'year', label: 'Ano', get: (q: Question) => String(q.payload.legalClassification?.examYear || '') },
  ];
  // STD02_COLLECTIONS_V1
  const collectionKey = 'decorei:study-collections:v1:' + (recoveryUserId ?? 'local');
  const [collections, setCollections] = useState<Record<string,string[]>>(() => {
    try { const raw = JSON.parse(localStorage.getItem(collectionKey) || '{}'); return Object.fromEntries(Object.entries(raw).filter(([,v]) => Array.isArray(v) && v.every(x => typeof x === 'string'))) as Record<string,string[]>; } catch { return {}; }
  });
  const [collection, setCollection] = useState('');
  const [listName, setListName] = useState('');
  const [collectionMessage, setCollectionMessage] = useState('');
  const [edictOnly, setEdictOnly] = useState(false);
  const [edictId, setEdictId] = useState('');
  const [edictOptions, setEdictOptions] = useState<{id:string;title:string}[]>([]);
  const [edictOptionsError, setEdictOptionsError] = useState('');
  useEffect(() => {
    if (!edictOnly || !recoveryUserId) return;
    let cancelled = false;
    void (async () => {
      try {
        const ids: {id:string;title:string}[] = [];
        for (let offset = 0; ;) {
          const {data,error} = await supabase.from('study_edicts').select('id,title').eq('user_id',recoveryUserId).order('id').range(offset,offset+499);
          if (error) throw error;
          if (!data?.length) break;
          ids.push(...data.map(r=>({id:String(r.id),title:String(r.title || r.id)}))); offset += data.length;
        }
        if (!cancelled) {setEdictOptions(ids);setEdictOptionsError('');}
      } catch {if (!cancelled) setEdictOptionsError('Falha ao carregar editais.');}
    })();
    return () => {cancelled = true;};
  }, [edictOnly,recoveryUserId]);
  const [linkedIds, setLinkedIds] = useState<Set<string> | null>(null);
  const [linkMessage, setLinkMessage] = useState('');
  useEffect(() => {
    if (!edictOnly || !recoveryUserId) return;
    let cancelled = false;
    setLinkedIds(null); setLinkMessage('Carregando vínculos confirmados...');
    void (async () => {
      try {
        const ids = new Set<string>();
        for (let offset = 0; ; ) {
          let query = supabase.from('study_edict_question_links').select('id,question_id,study_edict_topics!inner(edict_id)').eq('user_id',recoveryUserId).eq('confirmed',true);
          if (edictId) query = query.eq('study_edict_topics.edict_id',edictId);
          const {data,error} = await query.order('id').range(offset,offset+499);
          if (error) throw error;
          const rows = data ?? []; if (!rows.length) break;
          rows.forEach(row => ids.add(String(row.question_id))); offset += rows.length;
        }
        if (!cancelled) { setLinkedIds(ids); setLinkMessage(ids.size + ' questões vinculadas aos seus editais.'); }
      } catch { if (!cancelled) setLinkMessage('Falha ao carregar vínculos. Desative o filtro ou tente novamente.'); }
    })();
    return () => { cancelled = true; };
  }, [edictOnly,recoveryUserId,edictId]);
  const saveCollections = (next: Record<string,string[]>) => {
    if (collectionLock.current) return;
    try { localStorage.setItem(collectionKey,JSON.stringify(next)); setCollections(next); setCollectionMessage('Salvo neste dispositivo.'); } catch { setCollectionMessage('Não foi possível salvar a lista.'); }
  };
  // STD03_COLLECTION_SYNC_V1: explicit synchronization, no silent overwrite.
  const [collectionBusy,setCollectionBusy] = useState(false);
  const [collectionConflict,setCollectionConflict] = useState(false);
  const collectionLock = useRef(false);
  const syncCollections = async (choice: 'check' | 'local' | 'remote' = 'check') => {
    if (!recoveryUserId || collectionLock.current) return;
    collectionLock.current = true;
    setCollectionBusy(true);
    try {
      const {data: auth,error: authError} = await supabase.auth.getUser();
      if (authError || auth.user?.id !== recoveryUserId) throw new Error('Usuario nao autenticado');
      const {data,error} = await supabase.from('study_collections').select('revision,document').eq('user_id',recoveryUserId).maybeSingle();
      if (error) throw error;
      const remote = (data?.document ?? {}) as Record<string,string[]>;
      if (Object.values(remote).some(v=>!Array.isArray(v)||v.some(x=>typeof x!=='string'))) throw new Error('Documento remoto invalido');
      const raw = localStorage.getItem(collectionKey);
      const local = JSON.parse(raw || '{}') as Record<string,string[]>;
      const revision = Number(data?.revision ?? 0);
      const canonical = (doc: Record<string,string[]>) => JSON.stringify(Object.keys(doc).sort().map(k=>[k,[...new Set(doc[k])].sort()]));
      const same = canonical(local) === canonical(remote);
      const base = localStorage.getItem(collectionKey+':base');
      if (choice === 'check' && data && !same && base !== canonical(remote) && (Object.keys(local).length || base !== null)) {
        setCollectionConflict(true); setCollectionMessage('Versoes diferentes. Escolha qual manter.'); return;
      }
      if (choice !== 'check' && !data && choice === 'remote') throw new Error('Nao existe versao remota');
      if (choice !== 'check' || (data && !same)) localStorage.setItem(collectionKey+':backup:'+Date.now(),JSON.stringify({local,remote,revision}));
      if (localStorage.getItem(collectionKey) !== raw) throw new Error('Colecao local mudou; tente novamente');
      if (choice === 'remote' || (choice === 'check' && data && !Object.keys(local).length && base === null)) {
        localStorage.setItem(collectionKey,JSON.stringify(remote)); setCollections(remote);
        localStorage.setItem(collectionKey+':base',canonical(remote));
      } else if (!same || !data) {
        const {data: receipt,error: saveError} = await supabase.rpc('decorei_save_collections_v1',{p_expected_revision:revision,p_document:local});
        if (saveError) throw saveError;
        if (receipt?.conflict) {setCollectionConflict(true);setCollectionMessage('Conflito remoto. Nenhuma versao substituida.');return;}
        if (receipt?.ok !== true) throw new Error('Gravacao nao confirmada');
        localStorage.setItem(collectionKey+':base',canonical(local));
      } else localStorage.setItem(collectionKey+':base',canonical(remote));
      setCollectionConflict(false);setCollectionMessage('Colecoes sincronizadas com a nuvem.');
    } catch(e) {setCollectionMessage('Falha na sincronizacao: '+(e instanceof Error?e.message:String(Reflect.get(Object(e),'message')??e)));}
    finally {collectionLock.current = false;setCollectionBusy(false);}
  };
  // STD05_AUTO_COLLECTIONS_V1
  const syncRef = useRef(syncCollections);
  syncRef.current = syncCollections;
  useEffect(() => {
    if (!recoveryUserId || collectionConflict) return;
    const run = () => { if (navigator.onLine) void syncRef.current(); };
    const timer = window.setTimeout(run, 1500);
    window.addEventListener('online', run);
    window.addEventListener('focus', run);
    return () => { window.clearTimeout(timer); window.removeEventListener('online', run); window.removeEventListener('focus', run); };
  }, [recoveryUserId, collections, collectionConflict]);
  const toggleCollection = (name:string,id:string) => {
    const ids = collections[name] ?? [];
    saveCollections({...collections,[name]:ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]});
  };
  const latest = new Map<string, AttemptLogItem>();
  for (const a of attempts) {
    const old = latest.get(a.question_id);
    if (!old || Date.parse(a.created_at) > Date.parse(old.created_at)) latest.set(a.question_id, a);
  }
  const base = originQuestions.filter(q => !selectedSubjects.length || selectedSubjects.includes(q.subject));
  const matches = (q: Question, except = '') => fields.every(f => f.key === except || !filters[f.key] || f.get(q) === filters[f.key]);
  const filteredQuestions = base.filter(q => {
    const last = latest.get(q.id);
    return (!collection || (collections[collection] ?? []).includes(q.id)) && (!edictOnly || linkedIds?.has(q.id) === true) && matches(q) && (!filters.performance || (historyReady && (filters.performance === 'new' ? !last : filters.performance === 'wrong' ? last?.is_correct === false : last?.is_correct === true)));
  });

  const pool = filteredQuestions.slice(0, questionLimit);

  // EDT28_STUDY_RECOVERY_V1
  useEffect(() => {
    if (!recoveryUserId || queue.length > 0) return;

    if (resumeRecovery()) {
      setShowSetup(false);
      return;
    }

    if (
      questions.length > 0 &&
      (sessionMode !== 'study' || directedSession)
    ) {
      startSession(questions, sessionMode);
      setShowSetup(false);
    }
  }, [
    recoveryUserId,
    queue.length,
    resumeRecovery,
    questions,
    sessionMode,
    startSession,
    directedSession,
  ]);

  const handleStartStudy = () => {
    if (pool.length === 0) return;
    startSession(pool, sessionMode);
    setShowSetup(false);
  };

  const handleSelectChoice = (choice: string) => {
    if (!currentQuestion || isFinished) return;
    selectDraftChoice(currentQuestion.id, choice);
  };

  const handleConfirmChoice = (choice: string, isCorrect: boolean) => {
    if (!currentQuestion || isFinished) return;
    recordAnswer(currentQuestion.id, choice, isCorrect);
  };

  const handleSkipQuestion = () => {
    if (!currentQuestion || isFinished) return;

    // EDT28_KEEP_DRAFT_V1: preservar selecao ao navegar.

    if (currentIndex + 1 < queue.length) {
      goNext();
    }
  };

  const handleFinish = () => {
    if (isFinished) return;

    const logs = finishSession();

    onSessionSubmitted?.(queue, answersByQuestionId, sessionMode);
    onSessionFinished?.(logs);
  };

  if (recoveryError) {
    console.warn(recoveryError);
  }

  if (showSetup && sessionMode === 'study') {
    return (
      <SessionSetup
        mode="study"
        questions={filteredQuestions}
        extraFilters={<section className="space-y-3"><SectionTitle>Filtros direcionados</SectionTitle>
          {/* EXP03_REAL_FILTERS_V1 */}
          <ExportFooterPortal>
            <DSButton
              type="button"
              className="inline-flex w-auto items-center rounded-md border border-slate-500/25 px-2.5 py-1 text-xs font-normal text-slate-300 hover:bg-white/5 disabled:opacity-40"
              disabled={filteredQuestions.length === 0}
              onClick={() => {
                void import('../../services/exportReport')
                  .then(m => m.printQuestions(filteredQuestions, true))
                  .catch(e => uiNotify(String(e), 'error'));
              }}
            >
              PDF de todas as questões filtradas
            </DSButton>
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
              PDF das questões desta sessão
            </DSButton>
          </ExportFooterPortal><div className="space-y-2"><label>Lista neste dispositivo<DSSelect className="w-full rounded bg-slate-800 p-2 text-white" value={collection} onChange={e=>setCollection(e.target.value)}><option value="">Todas</option><option value="Favoritos">Favoritos</option>{Object.keys(collections).filter(n=>n!=='Favoritos').sort().map(n=><option key={n}>{n}</option>)}</DSSelect></label><label className="flex gap-2"><DSInput type="checkbox" checked={edictOnly} onChange={e=>setEdictOnly(e.target.checked)}/>Somente questões com vínculo confirmado em meus editais</label>{edictOnly && <div><label>Edital específico<DSSelect className="w-full rounded bg-slate-800 p-2 text-white" value={edictId} onChange={e=>{setLinkedIds(null);setEdictId(e.target.value);}}><option value="">Todos os editais</option>{edictOptions.map(e=><option key={e.id} value={e.id}>{e.title}</option>)}</DSSelect></label><p role="status">{edictOptionsError || linkMessage}</p></div>}<div className="flex flex-wrap gap-2"><DSInput className="rounded bg-slate-800 p-2 text-white" placeholder="Nome da nova lista" value={listName} maxLength={80} onChange={e=>setListName(e.target.value)}/><DSButton type="button" className="ds-primary" onClick={()=>{const n=listName.trim(); if(!n || Object.prototype.hasOwnProperty.call(collections,n) || n==='Favoritos') return; saveCollections({...collections,[n]:[]});setListName('');}}>Criar lista</DSButton>{collection && collection !== 'Favoritos' && <><DSButton type="button" className="ds-primary" disabled={collectionBusy} onClick={()=>{const n=listName.trim();if(!n || n==='Favoritos' || Object.prototype.hasOwnProperty.call(collections,n)) return;const next={...collections,[n]:collections[collection] ?? []};delete next[collection];saveCollections(next);setCollection(n);setListName('');}}>Renomear lista selecionada</DSButton><DSButton type="button" className="ds-primary" disabled={collectionBusy} onClick={async () => {if(!await uiConfirm('Excluir somente esta lista? As questões serão preservadas.'))return;try{localStorage.setItem(collectionKey+':backup:'+Date.now(),JSON.stringify(collections));const next={...collections};delete next[collection];saveCollections(next);setCollection('');}catch{setCollectionMessage('Falha ao preservar backup. Lista mantida.');}}}>Excluir lista selecionada</DSButton></>}</div><div className="flex flex-wrap gap-2"><DSButton type="button" className="ds-primary" disabled={collectionBusy} onClick={()=>void syncCollections()}>Sincronizar favoritos e listas</DSButton>{collectionConflict && <><DSButton type="button" className="ds-primary" disabled={collectionBusy} onClick={()=>void syncCollections('local')}>Manter versao local</DSButton><DSButton type="button" className="ds-primary" disabled={collectionBusy} onClick={()=>void syncCollections('remote')}>Recuperar versao remota</DSButton></>}</div><p role="status">{collectionBusy?'Sincronizando...':collectionMessage}</p></div><div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {fields.map(f => <label key={f.key} className="block text-sm">{f.label}<DSSelect className="w-full rounded bg-slate-800 p-2 text-white" value={filters[f.key] || ''} onChange={e => setFilters(old => ({...old, [f.key]: e.target.value}))}><option value="">Todos</option>{Array.from(new Set(base.filter(q => matches(q, f.key)).map(f.get).filter(Boolean))).concat(filters[f.key] || []).filter((v,i,a) => v && a.indexOf(v) === i).sort().map(v => <option key={v} value={v}>{v}</option>)}</DSSelect></label>)}
          <label className="block text-sm">Desempenho (última tentativa){!historyReady && <span role="status"> — Histórico indisponível ou carregando. Limpe os filtros para estudar sem este critério.</span>}<DSSelect className="w-full rounded bg-slate-800 p-2 text-white" disabled={!historyReady} value={filters.performance || ''} onChange={e => setFilters(old => ({...old, performance:e.target.value}))}><option value="">Todos</option><option value="new">Inéditas no histórico completo</option><option value="wrong">Última errada</option><option value="correct">Última correta</option></DSSelect></label>
        </div><DSButton type="button" className="ds-primary" onClick={() => {setFilters({});setCollection('');setEdictOnly(false);setEdictId('');}}>Limpar filtros direcionados</DSButton></section>}
        origin={origin}
        setOrigin={setOrigin}
        subjects={availableSubjects}
        selectedSubjects={selectedSubjects}
        setSelectedSubjects={setSelectedSubjects}
        limit={questionLimit}
        setLimit={setQuestionLimit}
        limits={[1, 5, 10, 20, 30, 50, 100]}
        sessionCount={pool.length}
        onStart={handleStartStudy}
      />
    );
  }
  if (queue.length === 0) {
    return (
      <div className="bg-[#0f1626] rounded-xl border border-sky-400/20 p-6 text-sm text-white">
        Nenhuma questão disponível para estudo no momento.
      </div>
    );
  }

  if (isFinished) {
    return (
      <DS9Panel className="ds-page ds-panel space-y-6">
        <SectionTitle className="text-lg font-bold text-white">Resumo da Sessão</SectionTitle>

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

        <SessionResultReview
          questions={queue}
          answers={answersByQuestionId}
          getAnswerLetter={getAnswerLetter}
          getCorrectLetter={getConfirmedCorrectLetter}
        />

        <DSButton
          type="button"
          onClick={async () => {
            if (sessionMode === 'review' || directedSession) {
              if (!onReturnToReview || returningToReview) return;
              setReturningToReview(true);
              try {
                await onReturnToReview();
              } finally {
                setReturningToReview(false);
              }
            } else {
              setShowSetup(true);
            }
          }}
          disabled={returningToReview}
          className="ds-primary"
        >
          {sessionMode === 'review' ? returningToReview ? 'Atualizando revisões...' : 'Voltar às revisões' : directedSession ? 'Voltar ao painel' : 'Nova sessão'}
        </DSButton>
      </DS9Panel>
    );
  }

  return (
    <div className="ds-page space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0f1626] rounded-xl border border-sky-400/20 px-4 py-3 text-sm">
        <span className="font-medium text-white">
          Questão {currentIndex + 1} de {queue.length}
        </span>

        <span className="text-sky-200/75">
          Tempo: {formatSessionTime(elapsedSeconds)} | Respondidas: {summary.answeredCount} | Em branco: {summary.unansweredCount}
        </span>
      </div>

      {currentQuestion && <div className="flex flex-wrap gap-2 items-center"><DSButton type="button" className="ds-primary" onClick={()=>toggleCollection('Favoritos',currentQuestion.id)}>{collections.Favoritos?.includes(currentQuestion.id)?'Remover favorito':'Favoritar questão'}</DSButton>{Object.keys(collections).filter(n=>n!=='Favoritos').map(n=><DSButton key={n} type="button" className="ds-primary" onClick={()=>toggleCollection(n,currentQuestion.id)}>{collections[n].includes(currentQuestion.id)?'Remover de ':'Adicionar a '}{n}</DSButton>)}<span role="status">{collectionMessage}</span></div>}
      {currentQuestion && (
        <QuestionCard
          question={currentQuestion}
          selectedChoice={selectedChoice}
          isAnswered={isCurrentAnswered}
          onSelectChoice={handleSelectChoice}
          onConfirmChoice={handleConfirmChoice}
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
          Finalizar sessão
        </DSButton>
      </div>

      <div className="flex flex-wrap gap-1.5 pt-1">
        {queue.map((question, index) => (
          <DSButton
            key={question.id}
            type="button"
            onClick={() => goToIndex(index)}
            className={`w-8 h-8 rounded-md text-xs font-semibold border cursor-pointer ${
              index === currentIndex
                ? 'bg-blue-600/25 text-blue-200 border-blue-500/40'
                : 'bg-[#0b1833]/80 text-white border-sky-400/20 hover:bg-blue-500/80'
            }`}
          >
            {index + 1}
          </DSButton>
        ))}
      </div>
    </div>
  );
}
