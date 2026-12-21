import { uiConfirm, uiAlert } from '../components/ui/dialogs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { calculateSessionSummary } from '../engines/performanceEngine';
import type { Question, SessionAnswerRecord, SessionSummary } from '../types';

export type SessionMode = 'study' | 'review' | 'simulado';

export interface SessionQuestionTimeLog {
  session_id: string;
  question_id: string;
  session_mode: SessionMode;
  elapsed_seconds: number;
  was_answered: boolean;
}

export interface SessionRecoveryMetadata {
  minutes: number;
  title: string;
  edictId: string;
  allocation: {
    name: string;
    count: number;
    source: string;
  }[];
}

// EXP04_RECOVERY_META_V1
export interface UseStudySessionOptions {
  allowChangeAnswer?: boolean;
  recoveryUserId?: string;
  recoveryScope?: SessionMode;
}

function createSessionId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    const value = character === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function useStudySession(options?: UseStudySessionOptions) {
  const allowChangeAnswer = options?.allowChangeAnswer ?? false;
  const [queue, setQueue] = useState<Question[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [mode, setMode] = useState<SessionMode>('study');
  const [answersByQuestionId, setAnswersByQuestionId] = useState<Record<string, SessionAnswerRecord>>({});
  const [draftChoiceByQuestionId, setDraftChoiceByQuestionId] = useState<Record<string, string>>({});
  const [timeSpentByQuestionId, setTimeSpentByQuestionId] = useState<Record<string, number>>({});
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isFinished, setIsFinished] = useState(false);

  // EDT28_TIMER_PAUSE_V2
  const pausedAtRef = useRef<number | null>(null);
  const pausedQuestionRef = useRef(false);
  const sessionStartRef = useRef(Date.now());
  const sessionIdRef = useRef(createSessionId());
  const sessionMetadataRef =
    useRef<SessionRecoveryMetadata | null>(null);
  const questionStartRef = useRef<number | null>(null);
  const questionTimesRef = useRef<Record<string, number>>({});

  const currentQuestion = queue[currentIndex] ?? null;
  const currentRecord = currentQuestion ? answersByQuestionId[currentQuestion.id] : undefined;
  const isCurrentAnswered = Boolean(currentRecord);
  const selectedChoice = currentQuestion
    ? currentRecord?.choice ?? draftChoiceByQuestionId[currentQuestion.id] ?? null
    : null;

  const commitCurrentQuestionTime = useCallback((now = Date.now()) => {
    if (!currentQuestion || questionStartRef.current === null) return 0;

    const elapsedMs = Math.max(0, now - questionStartRef.current);
    const id = String(currentQuestion.id);
    const totalMs = (questionTimesRef.current[id] ?? 0) + elapsedMs;

    questionTimesRef.current[id] = totalMs;
    setTimeSpentByQuestionId((prev) => ({
      ...prev,
      [id]: Math.round(totalMs / 1000),
    }));

    questionStartRef.current = null;
    return totalMs;
  }, [currentQuestion]);

  const startSession = useCallback((
    questions: Question[],
    nextMode: SessionMode = 'study',
    configuration?: {
      sessionId?: string;
      metadata?: SessionRecoveryMetadata;
    }
  ) => {
    const now = Date.now();

    setQueue(questions);
    setMode(nextMode);
    setCurrentIndex(0);
    setAnswersByQuestionId({});
    setDraftChoiceByQuestionId({});
    setTimeSpentByQuestionId({});

    questionTimesRef.current = {};
    sessionIdRef.current =
      configuration?.sessionId ?? createSessionId();

    sessionMetadataRef.current =
      configuration?.metadata
        ? structuredClone(configuration.metadata)
        : null;

    sessionStartRef.current = now;
    pausedAtRef.current = null;
    pausedQuestionRef.current = false;
    questionStartRef.current = questions.length > 0 ? now : null;

    setElapsedSeconds(0);
    setIsFinished(false);
  }, []);

  const clearSession = useCallback(() => {
    setQueue([]);
    setCurrentIndex(0);
    setAnswersByQuestionId({});
    setDraftChoiceByQuestionId({});
    setTimeSpentByQuestionId({});
    questionTimesRef.current = {};
    questionStartRef.current = null;
    sessionIdRef.current = createSessionId();
    sessionMetadataRef.current = null;
    setElapsedSeconds(0);
    setIsFinished(false);
  }, []);

  const goToIndex = useCallback((targetIdx: number) => {
    if (targetIdx < 0 || targetIdx >= queue.length || targetIdx === currentIndex) return;

    commitCurrentQuestionTime();
    setCurrentIndex(targetIdx);
    questionStartRef.current = Date.now();
  }, [queue.length, currentIndex, commitCurrentQuestionTime]);

  const goNext = useCallback(() => {
    if (currentIndex + 1 < queue.length) {
      goToIndex(currentIndex + 1);
    }
  }, [currentIndex, goToIndex, queue.length]);

  const goPrevious = useCallback(() => {
    if (currentIndex > 0) {
      goToIndex(currentIndex - 1);
    }
  }, [currentIndex, goToIndex]);

  const selectDraftChoice = useCallback((questionId: string, choice: string) => {
    if (answersByQuestionId[questionId] && !allowChangeAnswer) return;

    setDraftChoiceByQuestionId((prev) => ({
      ...prev,
      [questionId]: choice,
    }));
  }, [answersByQuestionId, allowChangeAnswer]);

  // NAVEGACAO_V2
  const clearDraftChoice = useCallback((questionId: string) => {
    if (isFinished || answersByQuestionId[questionId]) return;

    setDraftChoiceByQuestionId(previous => {
      const next = { ...previous };
      delete next[questionId];
      return next;
    });
  }, [answersByQuestionId, isFinished]);

  const recordAnswer = useCallback((questionId: string, choice: string, isCorrect: boolean) => {
    const existing = answersByQuestionId[questionId];

    if (existing && !allowChangeAnswer) {
      return existing;
    }

    const now = Date.now();
    let totalMs = questionTimesRef.current[String(questionId)] ?? 0;

    if (
      currentQuestion &&
      String(currentQuestion.id) === String(questionId) &&
      questionStartRef.current !== null
    ) {
      totalMs += Math.max(0, now - questionStartRef.current);
      questionTimesRef.current[String(questionId)] = totalMs;
      // EDT28_FULL_TIME_V1: continue timing explanation and review.
      questionStartRef.current = pausedAtRef.current === null ? now : null;

      setTimeSpentByQuestionId((prev) => ({
        ...prev,
        [String(questionId)]: Math.round(totalMs / 1000),
      }));
    }

    const record: SessionAnswerRecord = {
      questionId,
      choice,
      isCorrect,
      answeredAt: now,
      responseSeconds: Math.max(1, Math.round(totalMs / 1000)),
    };

    setAnswersByQuestionId((prev) => ({
      ...prev,
      [questionId]: record,
    }));

    setDraftChoiceByQuestionId((prev) => ({
      ...prev,
      [questionId]: choice,
    }));

    return record;
  }, [answersByQuestionId, allowChangeAnswer, currentQuestion]);

  const finishSession = useCallback((): SessionQuestionTimeLog[] => {
    commitCurrentQuestionTime();

    const now = Date.now();
    setElapsedSeconds(Math.max(0, Math.round(((pausedAtRef.current ?? now) - sessionStartRef.current) / 1000)));
    setIsFinished(true);

    return queue
      .filter((question) =>
        Object.prototype.hasOwnProperty.call(
          questionTimesRef.current,
          String(question.id)
        )
      )
      .map((question) => {
        const questionId = String(question.id);

        return {
          session_id: sessionIdRef.current,
          question_id: questionId,
          session_mode: mode,
          elapsed_seconds: Math.max(
            0,
            Math.round((questionTimesRef.current[questionId] ?? 0) / 1000)
          ),
          was_answered: Boolean(answersByQuestionId[questionId]),
        };
      });
  }, [commitCurrentQuestionTime, queue, mode, answersByQuestionId]);

  const reopenSession = useCallback(() => {
    const now = Date.now();
    sessionStartRef.current = now - elapsedSeconds * 1000;
    pausedAtRef.current = null;
    pausedQuestionRef.current = false;
    questionStartRef.current = currentQuestion ? now : null;
    setIsFinished(false);
  }, [elapsedSeconds, currentQuestion]);

  useEffect(() => {
    if (queue.length === 0 || isFinished) return;

    const update = () => {
      setElapsedSeconds(
        Math.max(0, Math.round(((pausedAtRef.current ?? Date.now()) - sessionStartRef.current) / 1000))
      );
    };

    update();
    const timer = window.setInterval(update, 1000);

    return () => window.clearInterval(timer);
  }, [queue.length, isFinished]);

  // EDT28_SESSION_SNAPSHOT_V1
  const exportSessionState = useCallback(() => {
    const now = Date.now();
    const times = { ...questionTimesRef.current };

    if (
      currentQuestion &&
      questionStartRef.current !== null &&
      !isFinished
    ) {
      const id = String(currentQuestion.id);

      times[id] = (times[id] ?? 0) +
        Math.max(0, now - questionStartRef.current);
    }

    return {
      version: 1 as const,
      sessionId: sessionIdRef.current,
      queue: [...queue],
      metadata: sessionMetadataRef.current
        ? structuredClone(sessionMetadataRef.current)
        : null,
      currentIndex,
      mode,
      answers: { ...answersByQuestionId },
      drafts: { ...draftChoiceByQuestionId },
      questionTimes: times,
      elapsedSeconds: isFinished
        ? elapsedSeconds
        : Math.max(
            0,
            Math.round(
              ((pausedAtRef.current ?? now) - sessionStartRef.current) / 1000
            )
          ),
      isFinished,
      updatedAt: now,
    };
  }, [
    queue,
    currentIndex,
    currentQuestion,
    mode,
    answersByQuestionId,
    draftChoiceByQuestionId,
    elapsedSeconds,
    isFinished,
  ]);

  const restoreSessionState = useCallback((
    snapshot: ReturnType<typeof exportSessionState>
  ) => {
    if (
      snapshot.version !== 1 ||
      !snapshot.sessionId ||
      !Array.isArray(snapshot.queue) ||
      snapshot.queue.length === 0 ||
      !Number.isInteger(snapshot.currentIndex) ||
      snapshot.currentIndex < 0 ||
      snapshot.currentIndex >= snapshot.queue.length ||
      !['study', 'review', 'simulado'].includes(snapshot.mode) ||
      !Number.isFinite(snapshot.elapsedSeconds) ||
      snapshot.elapsedSeconds < 0 ||
      !snapshot.answers ||
      !snapshot.drafts ||
      !snapshot.questionTimes ||
      Object.values(snapshot.questionTimes).some(
        value => !Number.isFinite(value) || value < 0
      )
    ) {
      throw new Error('Estado de sessao invalido');
    }

    const now = Date.now();

    pausedAtRef.current = null;
    pausedQuestionRef.current = false;
    sessionIdRef.current = snapshot.sessionId;

    const metadata = snapshot.metadata;

    sessionMetadataRef.current =
      metadata &&
      Number.isInteger(metadata.minutes) &&
      metadata.minutes >= 0 &&
      metadata.minutes <= 600 &&
      typeof metadata.title === 'string' &&
      typeof metadata.edictId === 'string' &&
      Array.isArray(metadata.allocation) &&
      metadata.allocation.every(r =>
        r &&
        typeof r.name === 'string' &&
        Number.isInteger(r.count) &&
        r.count >= 0 &&
        typeof r.source === 'string'
      )
        ? structuredClone(metadata)
        : null;
    sessionStartRef.current =
      now - snapshot.elapsedSeconds * 1000;

    questionTimesRef.current = {
      ...snapshot.questionTimes,
    };

    questionStartRef.current =
      snapshot.isFinished ? null : now;

    const seconds: Record<string, number> = {};

    Object.entries(snapshot.questionTimes).forEach(
      ([id, value]) => {
        seconds[id] = Math.round(value / 1000);
      }
    );

    setQueue(structuredClone(snapshot.queue));
    setCurrentIndex(snapshot.currentIndex);
    setMode(snapshot.mode);
    // EDT28_RESTORE_CHOICES_V1
    const restoredAnswers = {
      ...snapshot.answers,
    };

    const restoredDrafts: Record<string, string> = {
      ...snapshot.drafts,
    };

    Object.entries(restoredAnswers).forEach(
      ([id, answer]) => {
        if (typeof answer.choice === 'string') {
          restoredDrafts[String(id)] = answer.choice;
        }
      }
    );

    setAnswersByQuestionId(restoredAnswers);
    setDraftChoiceByQuestionId(restoredDrafts);

    console.info('[EDT28] Recuperacao', {
      questions: snapshot.queue.length,
      answers: Object.keys(restoredAnswers).length,
      selections: Object.keys(restoredDrafts).length,
      currentIndex: snapshot.currentIndex,
    });
    setTimeSpentByQuestionId(seconds);
    setElapsedSeconds(snapshot.elapsedSeconds);
    setIsFinished(snapshot.isFinished);
  }, []);

  // EDT28_AUTOSAVE_V1
  const recoveryKey =
    options?.recoveryUserId && options?.recoveryScope
      ? 'decorei:session-state:v1:' +
        encodeURIComponent(options.recoveryUserId) +
        ':' + options.recoveryScope
      : null;

  const [recoveryError, setRecoveryError] =
    useState<string | null>(null);

  const saveRecovery = useCallback(() => {
    if (!recoveryKey || queue.length === 0) return false;

    try {
      localStorage.setItem(
        recoveryKey,
        JSON.stringify(exportSessionState())
      );

      setRecoveryError(null);
      return true;
    } catch {
      setRecoveryError(
        'Nao foi possivel salvar a sessao localmente.'
      );
      return false;
    }
  }, [recoveryKey, queue.length, exportSessionState]);

  const resumeRecovery = useCallback(() => {
    if (!recoveryKey || queue.length > 0) return false;

    try {
      const raw = localStorage.getItem(recoveryKey);

      if (!raw) return false;

      const snapshot = JSON.parse(raw) as
        ReturnType<typeof exportSessionState>;

      if (snapshot.isFinished) return false;

      if (
        options?.recoveryScope &&
        snapshot.mode !== options.recoveryScope
      ) {
        throw new Error('Modo de recuperacao incompativel.');
      }

      restoreSessionState(snapshot);
      setRecoveryError(null);
      return true;
    } catch {
      setRecoveryError(
        'Nao foi possivel recuperar a sessao local.'
      );
      return false;
    }
  }, [
    recoveryKey,
    queue.length,
    restoreSessionState,
    options?.recoveryScope,
  ]);

  // SYN01: explicit remote recovery; never replace an active local session.
  const remoteLatest = useRef(exportSessionState);
  remoteLatest.current = exportSessionState;
  const remoteBusy = useRef(false);
  const remoteTrigger = useRef<(() => void) | null>(null);
  const remoteAgain = useRef(false);
  const remoteBlocked = useRef(new Set<string>());
  const remoteActive = useRef(queue.length > 0);
  remoteActive.current = queue.length > 0;
  const remoteUser = options?.recoveryUserId;
  const remoteScope = options?.recoveryScope;
  useEffect(() => {
    if (!remoteUser || !remoteScope || !recoveryKey) return;
    let disposed = false;
    const revisionKey = (id: string) => recoveryKey + ':remote-revision:' + id;
    const sync = async () => {
      if (disposed || !navigator.onLine) return;
      if (remoteBusy.current) { remoteAgain.current = true; return; }
      remoteBusy.current = true;
      const status = (message: string) => window.dispatchEvent(new CustomEvent('decorei:sync-status', {detail: message}));
      status('Sessao: sincronizando');
      try {
        const auth = await supabase.auth.getUser();
        if (disposed || auth.error || auth.data.user?.id !== remoteUser) return;
        if (!remoteActive.current) {
          const localRaw = localStorage.getItem(recoveryKey);
          if (localRaw && !JSON.parse(localRaw).isFinished) return;
          const result = await supabase.from('study_session_recovery')
            .select('session_id,revision,document').eq('user_id', remoteUser)
            .eq('mode', remoteScope).filter('document->>isFinished', 'eq', 'false').order('updated_at', { ascending: false }).limit(1);
          if (result.error) throw result.error;
          const row = result.data?.[0];
          if (disposed || remoteActive.current || !row) return;
          const snapshot = row.document as ReturnType<typeof exportSessionState>;
          if (snapshot.isFinished || snapshot.mode !== remoteScope || snapshot.sessionId !== row.session_id) return;
          if (remoteBlocked.current.has(row.session_id)) return;
          remoteBlocked.current.add(row.session_id);
          if (!await uiConfirm('Existe uma sessao remota interrompida. Recuperar neste dispositivo?')) return;
          if (disposed || remoteActive.current) return;
          restoreSessionState(snapshot);
          localStorage.setItem(revisionKey(row.session_id), String(row.revision));
          localStorage.setItem(recoveryKey, JSON.stringify(snapshot));
          remoteBlocked.current.delete(row.session_id);
          return;
        }
        const snapshot = remoteLatest.current();
        if (!snapshot.queue.length || snapshot.mode !== remoteScope || remoteBlocked.current.has(snapshot.sessionId)) return;
        const revision = Number(localStorage.getItem(revisionKey(snapshot.sessionId)) ?? '0');
        const result = await supabase.rpc('decorei_save_session_recovery_v1', {
          p_session_id: snapshot.sessionId, p_mode: snapshot.mode,
          p_expected_revision: revision, p_document: snapshot,
        });
        if (result.error) throw result.error;
        if (disposed) return;
        if (result.data?.ok === true) {
          localStorage.setItem(revisionKey(snapshot.sessionId), String(result.data.revision));
          status('Sessao: checkpoint salvo');
        } else {
          remoteBlocked.current.add(snapshot.sessionId);
          status('Sessao: conflito; copia local preservada');
          const remote = result.data?.document as ReturnType<typeof exportSessionState> | undefined;
          if (!remote || remote.sessionId !== snapshot.sessionId || remote.mode !== snapshot.mode) return;
          localStorage.setItem(recoveryKey + ':conflict:' + snapshot.sessionId + ':' + Date.now(), JSON.stringify(snapshot));
          if (remote.isFinished) {
            await uiAlert('A sessao remota esta finalizada. A copia local foi preservada; nao sera sobrescrita na nuvem.');
            return;
          }
          if (await uiConfirm('Conflito: recuperar a versao remota? A versao local ficara em copia de seguranca. Cancelar mantem a sessao local sem sincronizar.')) {
            localStorage.setItem(revisionKey(snapshot.sessionId), String(result.data.revision));
            localStorage.setItem(recoveryKey, JSON.stringify(remote));
            restoreSessionState(remote);
            remoteBlocked.current.delete(snapshot.sessionId);
            status('Sessao: versao remota recuperada');
          }
        }
      } catch (error) {
        status('Sessao: sincronizacao pendente');
        console.warn('[SYN02] Sincronizacao remota pendente', error);
        if (!disposed) setRecoveryError('Sincronizacao remota pendente; estado local preservado.');
      } finally {
        remoteBusy.current = false;
        if (remoteAgain.current && !disposed) { remoteAgain.current = false; void sync(); }
      }
    };
    remoteTrigger.current = () => { void sync(); };
    void sync();
    const interval = window.setInterval(() => { void sync(); }, 15000);
    const online = () => { void sync(); };
    window.addEventListener('online', online);
    return () => { disposed = true; remoteTrigger.current = null; window.clearInterval(interval); window.removeEventListener('online', online); };
  }, [remoteUser, remoteScope, recoveryKey, restoreSessionState]);

  // SYN02: checkpoint on completion or reopening, without waiting for the periodic timer.
  useEffect(() => {
    if (queue.length > 0) remoteTrigger.current?.();
  }, [isFinished, queue.length]);

  useEffect(() => {
    if (!recoveryKey || queue.length === 0) return;

    saveRecovery();

    const flush = () => {
      saveRecovery();
    };

    window.addEventListener('pagehide', flush);

    return () => {
      window.removeEventListener('pagehide', flush);
    };
  }, [recoveryKey, queue.length, saveRecovery]);

  useEffect(() => {
    if (queue.length === 0 || isFinished) return;

    const updateVisibility = () => {
      const now = Date.now();

      if (document.hidden || !document.hasFocus()) {
        if (pausedAtRef.current !== null) return;

        pausedAtRef.current = now;
        pausedQuestionRef.current =
          questionStartRef.current !== null;

        commitCurrentQuestionTime(now);

        setElapsedSeconds(
          Math.max(
            0,
            Math.round(
              (now - sessionStartRef.current) / 1000
            )
          )
        );

        saveRecovery();
        return;
      }

      if (pausedAtRef.current !== null) {
        sessionStartRef.current += Math.max(
          0,
          now - pausedAtRef.current
        );

        pausedAtRef.current = null;

        if (pausedQuestionRef.current && currentQuestion) {
          questionStartRef.current = now;
        }

        pausedQuestionRef.current = false;
        saveRecovery();
      }
    };

    document.addEventListener(
      'visibilitychange',
      updateVisibility
    );

    // EDT28_TIMER_FOCUS_V3
    window.addEventListener('blur', updateVisibility);
    window.addEventListener('focus', updateVisibility);

    updateVisibility();

    const focusMonitor = window.setInterval(
      updateVisibility,
      500
    );

    return () => {
      window.clearInterval(focusMonitor);
      window.removeEventListener('blur', updateVisibility);
      window.removeEventListener('focus', updateVisibility);

      document.removeEventListener(
        'visibilitychange',
        updateVisibility
      );
    };
  }, [
    queue.length,
    isFinished,
    currentQuestion,
    commitCurrentQuestionTime,
    saveRecovery,
  ]);

  const summary: SessionSummary = useMemo(() => {
    return calculateSessionSummary({
      totalQuestions: queue.length,
      answersByQuestionId,
      totalElapsedSeconds: elapsedSeconds,
    });
  }, [answersByQuestionId, queue.length, elapsedSeconds]);

  return {
    queue,
    currentIndex,
    currentQuestion,
    mode,
    answersByQuestionId,
    timeSpentByQuestionId,
    elapsedSeconds,
    currentRecord,
    isCurrentAnswered,
    selectedChoice,
    isFinished,
    summary,
    startSession,
    clearSession,
    goToIndex,
    goNext,
    goPrevious,
    selectDraftChoice,
    clearDraftChoice,
    recordAnswer,
    finishSession,
    reopenSession,
    exportSessionState,
    restoreSessionState,
    saveRecovery,
    resumeRecovery,
    recoveryError,
  };
}
