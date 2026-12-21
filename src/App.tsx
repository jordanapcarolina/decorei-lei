import { uiNotify } from './components/ui/dialogs';
import { useGamification } from './hooks/useGamification';
import { GamificationPage } from './modules/gamification/GamificationPage';
import type {GeneratedDraft} from './components/LexGeneratedPanel';
import type { Session } from '@supabase/supabase-js';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, useRef } from 'react';
const LexGlobalTutor = lazy(() => import('./components/LexGlobalTutor').then(m => ({ default: m.LexGlobalTutor })));
import { AuthPage } from './components/auth/AuthPage';
import { MainLayout, type AppRouteKey } from './components/layout/MainLayout';
// GAM05-I: saldo oficial fornecido pelo Supabase.
const AdminPage = lazy(() => import('./modules/admin/AdminPage').then(m => ({ default: m.AdminPage })));

const Notebooks = lazy(() => import('./modules/errors/Notebooks').then(m => ({ default: m.Notebooks })));
import { HomePage } from './modules/home/HomePage';
const LawsPage = lazy(() => import('./modules/laws/LawsPage').then(m => ({ default: m.LawsPage })));
const EditalPage = lazy(() => import('./modules/edital/EditalPage').then(m => ({ default: m.EditalPage })));
const ReviewPage = lazy(() => import('./modules/review/ReviewPage').then(m => ({ default: m.ReviewPage })));
const SimuladosPage = lazy(() => import('./modules/simulados/SimuladosPage').then(m => ({ default: m.SimuladosPage })));
const StudyPage = lazy(() => import('./modules/study/StudyPage').then(m => ({ default: m.StudyPage })));
import type { SessionMode, SessionQuestionTimeLog } from './hooks/useStudySession';
import type { SessionAnswerRecord } from './types';
const StatsPage = lazy(() => import('./modules/stats/StatsPage').then(m => ({ default: m.StatsPage })));
import { loadStudyBootstrapData } from './services/studyDataService';
import {
  loadUserSyncState,
  saveStudySession,
  type StudySessionAttemptInput,
  saveQuestionTimeLogs,
} from './services/syncService';
import { supabase } from './services/supabaseClient';
import { syncEdictSessions } from './services/edictSessionSyncService';
import type {
  AttemptLogItem,
  LawArticleItem,
  Question,
  QuestionProgress,
  QuestionReport,
  SubjectItem,
  UserProfile,
} from './types';



export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [route, setRoute] = useState<AppRouteKey>('home');
  const [edictLaw, setEdictLaw] = useState<{userId:string; ids:string[]}|null>(null);
  const [lexVisited, setLexVisited] = useState(false);
  const [edictTheory, setEdictTheory] = useState<{userId:string; text:string}|null>(null);
  useEffect(() => { if (route === 'lex') setLexVisited(true); }, [route]);
  const [generatedDrafts,setGeneratedDrafts]=useState<GeneratedDraft[]>([]);
  const [lexSimulation,setLexSimulation]=useState<Question[]|null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]); void subjects;
  const [lawArticles, setLawArticles] = useState<LawArticleItem[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, QuestionProgress>>({});
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [attempts, setAttempts] = useState<AttemptLogItem[]>([]);
  const [reports, setReports] = useState<QuestionReport[]>([]);
  const [customQueue, setCustomQueue] = useState<Question[] | null>(null);
  const [customQueueMode, setCustomQueueMode] = useState<SessionMode>('study');
  const [persistenceError, setPersistenceError] = useState<string | null>(null);
  const [dataLoadWarning, setDataLoadWarning] = useState<string | null>(null);

  const accountRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const menu = accountRef.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) {
        menu.open = false;
      }
    };

    const closeEscape = (event: KeyboardEvent) => {
      const menu = accountRef.current;
      if (event.key === 'Escape' && menu?.open) {
        menu.open = false;
        menu.querySelector('summary')?.focus();
      }
    };

    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeEscape);

    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeEscape);
    };
  }, []);

  const [historyReadyUser, setHistoryReadyUser] = useState<string | null>(null);
  const hydrationVersion = useRef(0);
  const hydrateForUser = useCallback(async (userId?: string) => {
    const version = ++hydrationVersion.current;
    setHistoryReadyUser(null);
    const data = await loadStudyBootstrapData(userId);
    let nextProgressMap = data.progressMap;
    const warnings = [...data.loadErrors];

    if (userId) {
      const synced = await loadUserSyncState(userId);

      if (!synced.error && synced.payload?.progressMap) {
        nextProgressMap = {
          ...synced.payload.progressMap,
          ...data.progressMap,
        };
      } else if (synced.error) {
        warnings.push(`Sincronização do progresso: ${synced.error}`);
      }
    }

    if (version !== hydrationVersion.current) return;
    setQuestions(data.questions);
    setSubjects(data.subjects);
    setLawArticles(data.lawArticles);
    setProgressMap(nextProgressMap);
    setProfile(data.profile);
    setAttempts(data.attempts);
    setHistoryReadyUser(userId && !data.loadErrors.some(e => e.startsWith('Histórico de respostas:') || e.startsWith('Supabase não')) ? userId : null);
    setReports(data.reports);

    setDataLoadWarning(
      warnings.length > 0
        ? `Atenção: alguns dados podem estar incompletos. ${warnings.join(' | ')}`
        : null
    );
  }, []);

  const refreshBootstrap = useCallback(async () => {
    try {
      const { data: currentSession } = await supabase.auth.getSession();
      await hydrateForUser(currentSession.session?.user.id);
    } catch (error) {
      console.error('Falha ao atualizar os dados do aplicativo:', error);
      setDataLoadWarning(
        `Não foi possível atualizar os dados. ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }, [hydrateForUser]);

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session ?? null);
      setAuthReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    setQuestions([]); setSubjects([]); setLawArticles([]); setProgressMap({});
    setProfile(null); setAttempts([]); setReports([]); setCustomQueue(null);
    setCustomQueueMode('study'); setRoute('home'); setLexVisited(false);
    setPersistenceError(null); setDataLoadWarning(null);
    if (!session?.user.id) { hydrationVersion.current++; return; }
    let active = true;
    hydrateForUser(session.user.id).catch((error) => {
      if (!active) return;

      console.error('Falha ao carregar os dados do aplicativo:', error);
      setDataLoadWarning(
        `Não foi possível carregar os dados. ${error instanceof Error ? error.message : String(error)}`
      );
    });
    return () => {
      active = false;
      hydrationVersion.current++;
    };
  }, [hydrateForUser, session?.user.id]);

  const isAdmin = Boolean(
    profile?.is_admin || session?.user?.app_metadata?.role === 'admin'
  );

  const remoteGamification = useGamification(
    session?.user.id,
    attempts.length
  );

  const gamification = useMemo(() => {
    const remote = remoteGamification.data;

    if (!remote) {
      return undefined;
    }

    return {
      xp: remote.summary.xp,
      level: remote.summary.level,
      xpInCurrentLevel: remote.summary.xpInCurrentLevel,
      xpToNextLevel: remote.summary.xpToNextLevel,
      medals: remote.achievements.achievements.map(item => ({
        id:item.id,
        title:item.title,
        desc:item.description,
        unlocked:item.unlocked,
        howToUnlock:item.description,
        progressLabel:`${item.value}/${item.target}`
      }))
    };
  },[remoteGamification.data]);

  const overallAccuracy = useMemo(() => {
    if (attempts.length === 0) return 0;
    const ok = attempts.filter((a) => a.is_correct).length;
    return Math.round((ok / attempts.length) * 100);
  }, [attempts]);

  const submittedBatchesRef = useRef<Set<string>>(new Set());
  const failedWrites = useRef(new Map<string, { userId: string; retry: () => Promise<void> }>());
  const persistenceQueueRef = useRef<Promise<void>>(Promise.resolve());

  const enqueueAttempts = useCallback((userId: string, payload: StudySessionAttemptInput[]) => {
    const batchKey = payload.map(attempt => attempt.attempt_key).sort().join('|');
    if (submittedBatchesRef.current.has(batchKey)) return;

    // EDT28_ATTEMPT_OUTBOX_V1
    const storageKey = 'decorei:attempt-outbox:v1:' + userId + ':' + batchKey;
    try {
      localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch (error) {
      setPersistenceError('Fila duravel de tentativas indisponivel: ' + String(error));
    }
    submittedBatchesRef.current.add(batchKey);

    const persist = async () => {
      try {
        const result = await saveStudySession(userId, payload);

        if (!result.ok || !result.progressMap) {
          throw new Error(
            result.error || 'Falha na gravacao transacional.'
          );
        }

        localStorage.removeItem(storageKey);
        failedWrites.current.delete(batchKey);
        const data = await loadStudyBootstrapData(userId);
        const { data: current } = await supabase.auth.getSession();
        if (current.session?.user.id !== userId) return;

        setProgressMap(result.progressMap);

        if (data.loadErrors.length > 0) {
          setDataLoadWarning(
            'Sessao salva, mas houve falha ao atualizar os dados: ' +
            data.loadErrors.join(' | ')
          );
        } else {
          setAttempts(data.attempts);
        }

        console.info('Sessao salva:', {
          saved: result.saved,
          duplicates: result.duplicates,
        });
      } catch (error) {
        submittedBatchesRef.current.delete(batchKey);
        failedWrites.current.set(batchKey, { userId, retry: persist });

        const message = error instanceof Error
          ? error.message
          : String(error);

        console.error('Falha na persistencia da sessao:', error);

        setPersistenceError(previous =>
          [previous, 'Persistencia da sessao: ' + message]
            .filter(Boolean)
            .join(' | ')
        );
      }
    };

    persistenceQueueRef.current =
      persistenceQueueRef.current.then(persist, persist);

  }, []);

  const handleSessionSubmitted = useCallback((
    submittedQuestions: Question[],
    answersByQuestionId: Record<string, SessionAnswerRecord>, sessionMode: SessionMode
  ) => {
    const userId = session?.user.id;

    const uniqueQuestions = Array.from(
      new Map(
        submittedQuestions.map(question => [question.id, question])
      ).values()
    );

    const answeredQuestions = uniqueQuestions.filter(
      question => Boolean(answersByQuestionId[question.id])
    );

    if (answeredQuestions.length === 0) return;

    if (!userId) {
      setPersistenceError('Sessao nao salva: usuario nao autenticado.');
      return;
    }

    const now = Date.now();

    const payload = answeredQuestions.map(question => {
      const answer = answersByQuestionId[question.id];
      const answeredAt = answer.answeredAt || now;

      return {
        question_id: question.id,
        session_mode: sessionMode,
        attempt_key: `${question.id}:${answeredAt}:${answer.choice}`,
        article: question.article ?? null,
        is_correct: answer.isCorrect,
        answered_at: answeredAt,
        response_seconds: Math.max(0, answer.responseSeconds || 0),
      };
    });

    enqueueAttempts(userId, payload);
  }, [session?.user.id, enqueueAttempts]);

  useEffect(() => {
    const userId = session?.user.id;
    if (!userId) return;
    const prefix = 'decorei:attempt-outbox:v1:' + userId + ':';
    const replay = () => {
      for (const key of Object.keys(localStorage).filter(k => k.startsWith(prefix))) {
        try {
          const payload = JSON.parse(localStorage.getItem(key) || 'null') as StudySessionAttemptInput[];
          if (!Array.isArray(payload) || !payload.length || payload.some(a => !a || typeof a.attempt_key !== 'string' || typeof a.question_id !== 'string')) throw new Error('Lote invalido');
          enqueueAttempts(userId, payload);
        } catch (error) {
          setPersistenceError('Fila de tentativas preservada: ' + String(error));
        }
      }
    };
    replay();
    window.addEventListener('online', replay);
    return () => window.removeEventListener('online', replay);
  }, [session?.user.id, enqueueAttempts]);

  const [, setSynStatus] = useState('Sincronizacao: aguardando');
  useEffect(() => {
    const userId = session?.user.id;
    if (!userId) return;
    let busy = false, disposed = false;
    const prefix = 'decorei:attempt-outbox:v1:' + userId + ':';
    const simKey = 'decorei:sim-history-pending:v1:' + userId;
    const status = (event: Event) => setSynStatus(String((event as CustomEvent).detail));
    const offline = () => setSynStatus('Offline: filas locais preservadas');
    const sync = async () => {
      if (busy || disposed) return;
      if (!navigator.onLine) { offline(); return; }
      busy = true;
      try {
        const auth = await supabase.auth.getUser();
        if (disposed || auth.data.user?.id !== userId) return;
        const put = async (mode: string, id: string, payload: unknown) => {
          const r = await supabase.rpc('decorei_save_session_recovery_v1', {p_session_id:id,p_mode:mode,p_expected_revision:0,p_document:{payload}});
          if (r.error) throw r.error;
          // Existing remote record is authoritative; never overwrite it.
        };
        for (const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))) {
          const payload = JSON.parse(localStorage.getItem(key) || 'null');
          if (!Array.isArray(payload) || !payload.length) continue;
          const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key)));
          const h = Array.from(bytes.slice(0,16), b=>b.toString(16).padStart(2,'0')).join('');
          const id = h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20,32);
          await put('outbox-attempt',id,payload);
        }
        const sims = JSON.parse(localStorage.getItem(simKey)||'[]');
        if (Array.isArray(sims)) for (const item of sims) {
          if (!item?.sessionId || !item.document) continue;
          const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('sim:'+item.sessionId)));
          const h = Array.from(bytes.slice(0,16), b=>b.toString(16).padStart(2,'0')).join('');
          await put('outbox-sim',h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20,32),item);
        }
        const rows = await supabase.from('study_session_recovery').select('session_id,mode,revision,document').eq('user_id',userId).in('mode',['outbox-attempt','outbox-sim']).filter('document->>done','is','null').limit(100);
        if (rows.error) throw rows.error;
        for (const row of rows.data ?? []) {
          if (disposed) return;
          const item = row.document?.payload;
          if (row.mode === 'outbox-attempt') {
            if (!Array.isArray(item) || !item.length || item.some(x=>!x || typeof x.attempt_key!=='string')) continue;
            const result = await saveStudySession(userId,item as StudySessionAttemptInput[]);
            if (!result.ok) continue;
          } else {
            if (!item?.sessionId || !item.document) continue;
            const r = await supabase.from('simulation_history').insert({user_id:userId,session_id:item.sessionId,edict_id:item.edictId,document:item.document});
            if (r.error && r.error.code !== '23505') continue;
          }
          const ack = await supabase.rpc('decorei_save_session_recovery_v1',{p_session_id:row.session_id,p_mode:row.mode,p_expected_revision:row.revision,p_document:{payload:item,done:true}});
          if (ack.error) throw ack.error;
        }
        if (!disposed) setSynStatus('Filas: verificacao remota realizada');
      } catch { if (!disposed) setSynStatus('Filas: sincronizacao pendente'); }
      finally { busy = false; }
    };
    window.addEventListener('decorei:sync-status',status);
    window.addEventListener('offline',offline);
    window.addEventListener('online',sync);
    const timer = window.setInterval(()=>void sync(),15000);
    void sync();
    return ()=>{disposed=true;window.clearInterval(timer);window.removeEventListener('decorei:sync-status',status);window.removeEventListener('offline',offline);window.removeEventListener('online',sync);};
  }, [session?.user.id]);

  const retryFailedWrites = () => {
    const userId = session?.user.id;
    const pending = [...failedWrites.current.values()].filter(item => item.userId === userId);
    for (const item of pending) persistenceQueueRef.current = persistenceQueueRef.current.then(item.retry, item.retry);
    setPersistenceError(null);
  };

  const handleStartCustomStudy = useCallback((selected: Question[], mode: SessionMode = 'study', origin: AppRouteKey = 'study') => {
    setCustomQueue(selected);
    setCustomQueueMode(mode);
    setRoute(mode === 'review' ? 'review' : origin);
  }, []);

  // FILA_REVISAO_V2
  const handleReturnToReview = useCallback(async (origin: AppRouteKey = 'review') => {
    await persistenceQueueRef.current;
    setCustomQueue(null);
    setCustomQueueMode('study');
    setRoute(origin);
  }, []);

  // EDT27_SESSION_INTEGRATION_V1
  const handleSessionFinished = useCallback(
    async (logs: SessionQuestionTimeLog[]) => {
      const userId = session?.user.id;

      if (!userId || logs.length === 0) return;

      const sessionIds = Array.from(
        new Set(logs.map(log => log.session_id))
      );

      const batchKey =
        'edict-time:' + userId + ':' +
        sessionIds.sort().join('|');

      // EDT28_TIME_OUTBOX_V1: retain completed time batches across reloads.
      const storageKey = 'decorei:time-outbox:v1:' + batchKey;
      try {
        localStorage.setItem(storageKey, JSON.stringify(logs));
      } catch (error) {
        setPersistenceError(previous => [previous, 'Fila local de tempo indisponível: ' + String(error)].filter(Boolean).join(' | '));
      }

      const persist = async () => {
        try {
          const { data: auth } =
            await supabase.auth.getSession();

          if (auth.session?.user.id !== userId) {
            throw new Error('Usuario alterado.');
          }

          const result = await saveQuestionTimeLogs(
            userId,
            logs
          );

          if (!result.ok) {
            throw new Error(
              result.error || 'Falha na cronometragem.'
            );
          }

          await syncEdictSessions(userId, sessionIds);

          localStorage.removeItem(storageKey);
          failedWrites.current.delete(batchKey);

          window.dispatchEvent(
            new Event('decorei:edict-activity-updated')
          );

          console.info(
            'EDT27: sessoes sincronizadas.',
            sessionIds
          );

        } catch (error) {
          failedWrites.current.set(
            batchKey,
            { userId, retry: persist }
          );

          const message = error instanceof Error
            ? error.message
            : String(error);

          setPersistenceError(previous =>
            [
              previous,
              'Cronometragem/Edital: ' + message
            ].filter(Boolean).join(' | ')
          );
        }
      };

      persistenceQueueRef.current =
        persistenceQueueRef.current.then(
          persist,
          persist
        );

      await persistenceQueueRef.current;

    }, [session?.user.id]);

  useEffect(() => {
    const userId = session?.user.id;
    if (!userId) return;
    const prefix = 'decorei:time-outbox:v1:edict-time:' + userId + ':';
    const replay = () => {
      try {
        const keys = Object.keys(localStorage).filter(key => key.startsWith(prefix));
        for (const key of keys) {
          const logs = JSON.parse(localStorage.getItem(key) || '[]') as SessionQuestionTimeLog[];
          if (Array.isArray(logs) && logs.length > 0) void handleSessionFinished(logs);
        }
      } catch (error) {
        setPersistenceError(previous => [previous, 'Recuperação da fila de tempo: ' + String(error)].filter(Boolean).join(' | '));
      }
    };
    replay();
    window.addEventListener('online', replay);
    return () => window.removeEventListener('online', replay);
  }, [session?.user.id, handleSessionFinished]);

  const handleSignOut = async () => {
    try {
      await persistenceQueueRef.current;
      const { error } = await supabase.auth.signOut();

      if (error) {
        throw error;
      }

      setRoute('home');
    } catch (error) {
      setPersistenceError(
        'Não foi possível sair da conta. ' +
        (error instanceof Error ? error.message : String(error))
      );
    }
  };

  const isQuestionReadyForResolution = (question: Question) => {
    const options = question.payload?.options ?? [];
    const index = question.payload?.correctIndex;
    return question.active !== false && question.payload?.answerConfirmed === true &&
      Number.isInteger(index) &&
      Number(index) >= 0 &&
      Number(index) < options.length;
  };

  const confirmedQuestions = useMemo(
    () => questions.filter(isQuestionReadyForResolution),
    [questions]
  );

  const studyQuestions = useMemo(
    () => customQueue && customQueue.length > 0
      ? customQueue.filter(isQuestionReadyForResolution)
      : confirmedQuestions,
    [customQueue, confirmedQuestions]
  );


  if (!authReady) {
    return (
      <div className="min-h-screen text-white bg-[#081226]/70 flex items-center justify-center text-sm text-sky-100/85" style={{ background: 'linear-gradient(125deg, #040811 0%, #071329 48%, #163469 100%)' }}>
        Carregando sessão...
      </div>
    );
  }

  if (!session) {
    return <AuthPage onAuthenticated={refreshBootstrap} />;
  }

  return (
    <div className="min-h-screen text-white bg-[#081226]/70" style={{ background: 'linear-gradient(125deg, #040811 0%, #071329 48%, #163469 100%)' }}>
<MainLayout
        activeRoute={route}
        timerUserId={session.user.id}
        userSlot={
          <details ref={accountRef} className="ds-account">
            <summary className="ds-account-trigger">
              <span className="ds-account-avatar">
                {(session.user.email?.charAt(0) || 'U').toUpperCase()}
              </span>
              <span>Minha conta</span>
              <span aria-hidden="true" className="ds-account-chevron">
                &#9662;
              </span>
            </summary>

            <div className="ds-account-menu">
              {/* ACCOUNT_HEADER_V1 */}

              <div className="ds-account-identity">
                <span className="ds-account-avatar ds-account-avatar-large">
                  {(session.user.email?.charAt(0) || 'U').toUpperCase()}
                </span>

                <div className="min-w-0">
                  <div className="font-semibold text-white">
                    Conta conectada
                  </div>

                  <div className="ds-account-email">
                    {session.user.email}
                  </div>

                  <div className="ds-account-role">
                    {isAdmin ? 'Perfil administrativo' : 'Estudante'}
                  </div>
                </div>
              </div>

              <div className="ds-account-divider" />

              <button
                type="button"
                onClick={handleSignOut}
                className="ds-account-signout"
              >
                Sair da conta
              </button>
            </div>
          </details>
        }
        onSelectRoute={(nextRoute) => {
        if (nextRoute !== 'review' || customQueueMode !== 'review') {
          setCustomQueue(null);
          setCustomQueueMode('study');
        }
        setRoute(nextRoute);
      }}>
        {/* Status técnico mantido internamente. */}
        {dataLoadWarning && (
          <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-amber-400/40 bg-amber-950/40 px-4 py-3 text-sm text-amber-100">
            <span>{dataLoadWarning}</span>
            <button type="button" onClick={() => setDataLoadWarning(null)} className="shrink-0 rounded border border-amber-300/30 px-2 py-1 hover:bg-amber-900/50">
              Fechar
            </button>
          </div>
        )}
        {persistenceError && (
          <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-amber-400/40 bg-amber-950/40 px-4 py-3 text-sm text-amber-100">
            <span>{persistenceError}</span>
            <button type="button" onClick={retryFailedWrites} className="rounded border px-2 py-1">Tentar novamente</button>
            <button type="button" onClick={() => setPersistenceError(null)} className="shrink-0 rounded border border-amber-300/30 px-2 py-1 hover:bg-amber-900/50">
              Fechar
            </button>
          </div>
        )}
        {/* EXP_UI_LAYOUT_REPAIR_V2 */}

<style>{`

  
  
  #root .exp-footer-specific-actions {
    display:flex;
    flex-direction:column;
    gap:2px;
    margin:4px 0;
    padding:4px 0;
    border-top:1px solid rgba(148,163,184,.12);
    border-bottom:1px solid rgba(148,163,184,.12);
  }

  #root .exp-footer-specific-actions button {
    display:block !important;
    width:100% !important;
    min-height:30px !important;
    padding:7px 12px !important;
    text-align:left !important;
    font-size:12px !important;
    font-weight:400 !important;
    color:#cbd5e1 !important;
    background:transparent !important;
    border:0 !important;
    box-shadow:none !important;
    border-radius:5px !important;
  }

  #root .exp-footer-specific-actions button:hover {
    background:rgba(255,255,255,.06) !important;
  }

  #root .exp-footer-specific-actions button:disabled {
    opacity:.35;
    cursor:not-allowed;
  }

#root .exp-export-footer {
    display:flex;
    justify-content:flex-end;
    align-items:center;
    position:relative;
    width:100%;
    flex-shrink:0;
    margin-top:20px;
    padding:10px 0 4px;
    border-top:1px solid rgba(148,163,184,.08);
  }

  #root .exp-export-footer details {
    width:auto;
    max-width:100%;
  }

  #root .exp-export-footer summary {
    width:auto !important;
    font-size:11px !important;
    font-weight:400 !important;
    padding:4px 9px !important;
    color:#94a3b8;
  }

  #root .exp-export-footer summary:hover {
    color:#e2e8f0;
  }

  #root .exp-export-footer button {
    font-size:12px !important;
    font-weight:400 !important;
  }

#root .exp-export-floating {
    position:relative;
    inset:auto;
    display:flex;
    justify-content:flex-end;
    flex:0 0 auto;
    z-index:24;
    width:auto;
    margin:0;
    padding:0;
  }

  #root .exp-export-menu {
    width:auto;
    max-width:calc(100vw - 80px);
  }

  #root .exp-export-menu > summary {
    width:auto !important;
    min-height:28px !important;
    padding:4px 9px !important;
    font-size:11px !important;
    font-weight:400 !important;
    border:1px solid rgba(148,163,184,.18);
    background:#101b2d;
    color:#94a3b8;
  }

  #root .exp-export-menu > summary:hover {
    color:#e2e8f0;
    background:#19283b;
  }

  #root .exp-export-menu > summary::-webkit-details-marker {
    display:none;
  }

  #root .exp-export-menu button {
    font-size:12px !important;
    font-weight:400 !important;
  }

  #root .dl-content[data-route="lex"] #exp01-content {
    display:contents !important;
  }

  #root .dl-content[data-route="lex"] .dl-lex-host:not([hidden]) {
    flex:1 1 0;
    min-height:0;
    min-width:0;
    overflow:hidden;
  }

  @media(max-width:767px) {

    #root .exp-export-floating {
      position:relative;
      inset:auto;
      display:flex;
      justify-content:flex-end;
      flex:0 0 auto;
      width:100%;
      padding:6px 12px;
      z-index:5;
    }

    #root .exp-export-footer {
      position:static;
      width:100%;
      margin-top:16px;
      padding:12px 0;
      align-items:flex-end;
      flex-direction:column;
    }

    #root .exp-export-floating details,
    #root .exp-export-footer details {
      max-width:100%;
    }

    #root .exp-export-floating details > div,
    #root .exp-export-footer details > div {
      position:static !important;
      inset:auto !important;
      width:min(280px,calc(100vw - 40px));
      max-width:100%;
      margin-top:6px;
    }

    #root .exp-export-menu > summary {
      min-height:36px !important;
    }
  }

`}</style>


<div id="exp01-content" className="exp-report-content" style={{display:"contents"}}><Suspense fallback={<div role="status" className="p-4 text-sm">Carregando módulo...</div>}>
        {route === 'gamification' && (
          <GamificationPage
            key={session.user.id}
            userId={session.user.id}
            data={remoteGamification.data}
            loading={remoteGamification.loading}
            error={remoteGamification.error}
            refresh={remoteGamification.refresh}
            subjects={Array.from(new Set(
              confirmedQuestions.map(q => String(q.subject || 'Geral'))
            )).sort()}
          />
        )}

        {route === 'home' && (
          <HomePage
            profile={profile}
            gamification={gamification}
            totalQuestions={confirmedQuestions.length}
            totalAttempts={attempts.length}
            overallAccuracy={overallAccuracy}
            questions={confirmedQuestions}
            progressMap={progressMap}
            attempts={attempts}
            lawArticles={lawArticles}
            onNavigate={(nextRoute) => {
              if (nextRoute !== 'review' || customQueueMode !== 'review') {
                setCustomQueue(null);
                setCustomQueueMode('study');
              }
              setRoute(nextRoute);
            }}
          />
        )}

        {(route === 'study' || (customQueue !== null && ['review','errors','laws'].includes(route))) && (
          <StudyPage historyReady={historyReadyUser === session.user.id} attempts={attempts} recoveryUserId={session.user.id} key={session.user.id + ":" + customQueueMode + ":" + (customQueue?.map(q => q.id).join(",") ?? "normal")} questions={studyQuestions} sessionMode={customQueueMode} onReturnToReview={() => handleReturnToReview(route)} directedSession={customQueue !== null} onSessionSubmitted={handleSessionSubmitted} onSessionFinished={handleSessionFinished} />
        )}

        {route === 'review' && customQueue === null && (
          <ReviewPage
            key={session.user.id}
            userId={session.user.id}
            questions={confirmedQuestions}
            progressMap={progressMap}
            onReschedule={async (operationId, items, date) => {
              const userId = session.user.id;
              const { data, error } = await supabase.rpc('decorei_reschedule_reviews_v1', {p_operation_id: operationId, p_items: items, p_new_date: date});
              if (error || data?.ok !== true) throw new Error(error?.message || 'Reagendamento não confirmado');
              const { data: rows, error: readError } = await supabase.from('question_progress').select('question_id,next_review').eq('user_id', userId).in('question_id', items.map(item => item.question_id));
              if (readError || !rows || rows.length !== items.length) throw new Error('Gravação confirmada, mas atualização das datas indisponível');
              const { data: current } = await supabase.auth.getSession();
              if (current.session?.user.id !== userId) throw new Error('Conta alterada');
              setProgressMap(previous => {
                const next = {...previous};
                for (const row of rows) if (next[row.question_id]) next[row.question_id] = {...next[row.question_id], next_review: Number(row.next_review)};
                return next;
              });
            }}
            onStartReviewSession={(selected) => handleStartCustomStudy(selected, 'review')}
          />
        )}

        {/* EDT_MODULE_V1 */}
        {route === 'edital' && (
          <Suspense fallback={<div role="status">Carregando edital...</div>}>
            <EditalPage
              key={session.user.id}
              userId={session.user.id}
              questions={confirmedQuestions}
              progressMap={progressMap}
              attempts={attempts}
              lawArticles={lawArticles}
              onTheory={(subject,topic)=>{setEdictTheory({userId:session.user.id,text:`Explique a teoria de ${subject}: ${topic}. Organize os conceitos, exemplos e pontos de prova.`});setCustomQueue(null);setRoute('lex');}}
              onLaw={ids=>{setEdictLaw({userId:session.user.id,ids});setCustomQueue(null);setRoute('laws');}}
              onStudy={selected => handleStartCustomStudy(selected, 'study')}
              onReview={selected => handleStartCustomStudy(selected, 'review')}
            />
          </Suspense>
        )}

        {route === 'laws' && customQueue === null && (
          <LawsPage
            key={session.user.id}
            edictArticleIds={edictLaw?.userId===session.user.id?edictLaw.ids:undefined}
            onClearEdictArticles={()=>setEdictLaw(null)}
            lawArticles={lawArticles}
            questions={confirmedQuestions}
            onArticlesAdded={(created) => setLawArticles((prev) => [...created, ...prev])}
            onTrainArticle={(_art, matching) => handleStartCustomStudy(matching, 'study', 'laws')}
          />
        )}

        {route === 'simulados' && (
          <SimuladosPage key={session.user.id} recoveryUserId={session.user.id} questions={lexSimulation ?? confirmedQuestions} onSessionSubmitted={handleSessionSubmitted} onSessionFinished={handleSessionFinished} />
        )}

        {route === 'errors' && customQueue === null && (
          <>
          
            <Notebooks key={session.user.id} userId={session.user.id} subjects={subjects.map(s => s.name)} questions={confirmedQuestions} progressMap={progressMap} attempts={attempts} historyReady={historyReadyUser === session.user.id} />
          </>
        )}

        {route === 'stats' && (
          <StatsPage
            key={session.user.id}
            userId={session.user.id}
            historyReady={historyReadyUser === session.user.id}
            questions={confirmedQuestions}
            progressMap={progressMap}
            attempts={attempts}
          />
        )}

        {route === 'admin' && (
          isAdmin ? (
            <Suspense fallback={<div role="status">Carregando administração...</div>}>
            <AdminPage
              generatedDrafts={generatedDrafts}
              onGeneratedLoaded={()=>setGeneratedDrafts([])}
              questions={questions}
              subjects={subjects}
              lawArticles={lawArticles}
              reports={reports}
              isAdmin={isAdmin}
              onQuestionCreated={(question) => { const normalized = { ...question, prompt: String(question.prompt ?? question.full_text ?? ''), full_text: String(question.full_text ?? question.prompt ?? '') }; setQuestions((prev) => [normalized, ...prev.filter((item) => String(item.id) !== String(normalized.id))]); }}
              onSubjectCreated={(subject) => setSubjects((prev) => [...prev.filter((item) => String(item.id) !== String(subject.id)), subject])}
              onArticlesCreated={(created) => setLawArticles((prev) => [...created, ...prev.filter((item) => !created.some((added) => String(added.id) === String(item.id)))])}
            />
            </Suspense>
          ) : (
            <div className="bg-[#0b1833]/80 rounded-xl border border-sky-400/20 p-6 text-sm text-sky-50 space-y-2">
              <div className="font-bold text-white">Acesso restrito a administradores</div>
              <p>
                Sua conta ({session.user.email}) ainda não possui perfil administrativo.
              </p>
            </div>
          )
        )}
      {(lexVisited || route === 'lex') && <div className="dl-lex-host" hidden={route !== 'lex'}><LexGlobalTutor edictTheory={edictTheory?.userId===session.user.id?edictTheory.text:undefined} onClearEdictTheory={()=>setEdictTheory(null)} onNotebook={()=>{setCustomQueue(null);setRoute('errors')}} onPlanningReview={()=>{setCustomQueue(null);setCustomQueueMode('study');setRoute('edital')}} onBankRefresh={refreshBootstrap} isAdmin={isAdmin} onImport={rows=>{if(isAdmin){setGeneratedDrafts(rows);setRoute('admin')}}} onSession={(rows,mode)=>{if(mode==='simulado'){setCustomQueue(null);setLexSimulation(rows);setRoute('simulados')}else{setLexSimulation(null);handleStartCustomStudy(rows,mode)}}} key={session.user.id} userId={session.user.id} route={route} questions={confirmedQuestions} attempts={attempts} progressMap={progressMap} laws={lawArticles} warning={dataLoadWarning || persistenceError} /></div>}
        </Suspense></div>
{route === 'lex' && (
<>
{/* EXP_UI_EXPORT_V1 */}
<div className="exp-export-lex-bottom">
  <details className="relative w-fit exp-export-menu">
    <summary
      className="flex cursor-pointer list-none items-center gap-2 rounded-md border border-slate-500/25 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/5"
      title="Opções de exportação"
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        aria-hidden="true"
      >
        <path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>
      </svg>
      Exportar
      <span aria-hidden="true">▾</span>
    </summary>

    <div className="absolute right-0 bottom-full z-50 mb-1 w-64 rounded-lg border border-slate-600 bg-[#0f172a] p-1 shadow-xl">

      {['home','study','stats','edital','simulados','errors','lex','review','laws','admin','gamification'].includes(route) && (
        <button
          type="button"
          className="block w-full rounded px-3 py-2 text-left text-xs text-slate-200 hover:bg-white/10"
          onClick={event=>{
            event.currentTarget.closest('details')?.removeAttribute('open');
            void import('./services/exportReport')
              .then(m=>m.printVisible(route))
              .catch(e=>uiNotify(String(e), 'error'));
          }}
        >
          PDF da página atual
        </button>
      )}

      <button
        type="button"
        className="block w-full rounded px-3 py-2 text-left text-xs text-slate-200 hover:bg-white/10"
        onClick={event=>{
          event.currentTarget.closest('details')?.removeAttribute('open');
          void import('./services/exportReport')
            .then(m=>m.printArchive(session.user.id,confirmedQuestions))
            .catch(e=>uiNotify(String(e), 'error'));
        }}
      >
        Históricos e relatórios
      </button>

    </div>
  </details>
</div>

</>
)}
{route !== 'lex' && (
<>
{/* EXP_UI_FOOTER_V1 */}
<div className="exp-export-footer">
  <details className="relative w-fit exp-export-menu">
    <summary
      className="flex cursor-pointer list-none items-center gap-2 rounded-md border border-slate-500/25 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/5"
      title="Opções de exportação"
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        aria-hidden="true"
      >
        <path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>
      </svg>
      Exportar
      <span aria-hidden="true">▾</span>
    </summary>

    <div className="absolute right-0 bottom-full z-50 mb-1 w-64 rounded-lg border border-slate-600 bg-[#0f172a] p-1 shadow-xl">

      {['home','study','stats','edital','simulados','errors','lex','review','laws','admin','gamification'].includes(route) && (
        <button
          type="button"
          className="block w-full rounded px-3 py-2 text-left text-xs text-slate-200 hover:bg-white/10"
          onClick={event=>{
            event.currentTarget.closest('details')?.removeAttribute('open');
            void import('./services/exportReport')
              .then(m=>m.printVisible(route))
              .catch(e=>uiNotify(String(e), 'error'));
          }}
        >
          PDF da página atual
        </button>
      )}

      {/* EXP_UI_MODULE_ACTIONS_V1 */}

      <div id="exp-footer-module-actions" />

      <button
        type="button"
        className="block w-full rounded px-3 py-2 text-left text-xs text-slate-200 hover:bg-white/10"
        onClick={event=>{
          event.currentTarget.closest('details')?.removeAttribute('open');
          void import('./services/exportReport')
            .then(m=>m.printArchive(session.user.id,confirmedQuestions))
            .catch(e=>uiNotify(String(e), 'error'));
        }}
      >
        Históricos e relatórios
      </button>

    </div>
  </details>
</div>

</>
)}

</MainLayout>

    </div>
  );
}

export default App;













