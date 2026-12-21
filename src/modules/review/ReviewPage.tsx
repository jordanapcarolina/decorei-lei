import { StatusIndicator as DS11StatusIndicator } from "../../components/ui/designSystem";
import { SectionBox as DS9SectionBox, MetricBox as DS9MetricBox } from "../../components/ui/designSystem";
import { Button as DSButton, Input as DSInput, Select as DSSelect } from "../../components/ui/designSystem";
import { SectionTitle } from '../../components/ui/designSystem';
import { uiNotify, uiConfirm } from '../../components/ui/dialogs';
import { ExportFooterPortal } from '../../components/ExportFooterPortal';
import { supabase } from '../../services/supabaseClient';
import { isReviewDue } from '../../engines/reviewSchedule';
import { useEffect, useState } from 'react';
import type { Question, QuestionProgress } from '../../types';

interface ReviewPageProps {
  userId: string;
  questions: Question[];
  progressMap: Record<string, QuestionProgress>;
  onReschedule: (operationId: string, items: {question_id: string; expected_next_review: number}[], date: string) => Promise<void>;
  onStartReviewSession?: (selectedQuestions: Question[]) => void;
}

const cycles = [1, 7, 15, 30];

export function ReviewPage({
  userId,
  questions,
  progressMap,
  onStartReviewSession,
  onReschedule,
}: ReviewPageProps) {
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [selectedReviews, setSelectedReviews] = useState<string[]>([]);
  const [newDate, setNewDate] = useState('');
  const [scheduleBusy, setScheduleBusy] = useState(false);
  const [scheduleMessage, setScheduleMessage] = useState('');
  const [pendingSchedule, setPendingSchedule] = useState<{id: string; items: {question_id: string; expected_next_review: number}[]; date: string} | null>(null);
  const storageKey = 'decorei:review-operation:v1:' + userId;
  const [history, setHistory] = useState<{id: string; question_id: string; previous_review: number; new_review: number; created_at: string}[]>([]);
  const [historyMessage, setHistoryMessage] = useState('');
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const value = JSON.parse(raw);
        if (typeof value.id !== 'string' || typeof value.date !== 'string' || !Array.isArray(value.items) || !value.items.length || value.items.length > 1000 || !value.items.every((x: {question_id: string; expected_next_review: number}) => typeof x.question_id === 'string' && Number.isSafeInteger(x.expected_next_review))) throw new Error('Operação inválida');
        setPendingSchedule(value);
        setNewDate(value.date);
        setScheduleMessage('Operação pendente recuperada. Repita para confirmar.');
      }
    } catch (error) { setScheduleMessage('Recuperação local indisponível: ' + String(error)); }
  }, [storageKey]);
  const loadHistory = async () => {
    setHistoryMessage('Carregando histórico...');
    const {data, error} = await supabase.from('review_schedule_history').select('id,question_id,previous_review,new_review,created_at').eq('user_id', userId).order('created_at', {ascending: false}).limit(100);
    if (error) { setHistoryMessage('Histórico indisponível: ' + error.message); return; }
    setHistory(data ?? []);
    setHistoryMessage(data?.length ? 'Até 100 registros recentes.' : 'Nenhum reagendamento registrado.');
  };
  const [limit, setLimit] = useState(20);
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [origin, setOrigin] = useState('all');
  const [cycle, setCycle] = useState(0);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const scheduled = questions.filter(q => {
    const p = progressMap[q.id];
    return p && p.attempts > 0 && p.next_review > 0;
  });

  const subjects = Array.from(
    new Set(scheduled.map(q => q.subject || 'Geral'))
  ).sort();

  const filtered = scheduled.filter(q =>
    (selectedSubjects.length === 0 || selectedSubjects.includes(q.subject || 'Geral')) && (origin === 'all' || (q.question_origin ?? 'unknown') === origin)
  );

  const getCycle = (q: Question) => {
    const interval = progressMap[q.id]?.interval_days ?? 1;
    if (interval <= 1) return 1;
    if (interval <= 7) return 7;
    if (interval <= 15) return 15;
    return 30;
  };

  const getDate = (q: Question) =>
    progressMap[q.id]?.next_review ?? 0;

  const formatDate = (value: number) =>
    new Date(value).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

  const isDue = (q: Question) => isReviewDue(getDate(q), now);

  const active = filtered
    .filter(q => cycle === 0 || getCycle(q) === cycle)
    .sort((a, b) => getDate(a) - getDate(b));

  const due = active.filter(isDue);
  const future = active.filter(q => !isDue(q));
  const overdue = due.filter(q => formatDate(getDate(q)) !== formatDate(now));
  const eligibleDue = onlyOverdue ? overdue : due;
  const sessionQueue = eligibleDue.slice(0, limit);

  const selectedActive = active.filter(q => selectedReviews.includes(q.id));
  const submitSchedule = async () => {
    if (scheduleBusy) return;
    if (!pendingSchedule && (!newDate || selectedActive.length < 1 || selectedActive.length > 1000)) return;
    const operation = pendingSchedule ?? {id: crypto.randomUUID(), date: newDate, items: selectedActive.map(q => ({question_id: q.id, expected_next_review: getDate(q)}))};
    if (!pendingSchedule && !await uiConfirm(`Reagendar ${operation.items.length} questões para ${operation.date}? O ciclo será preservado.`)) return;
    try { localStorage.setItem(storageKey, JSON.stringify(operation)); }
    catch (error) { setScheduleMessage('Não foi possível proteger a operação localmente: ' + String(error)); return; }
    setPendingSchedule(operation);
    setScheduleBusy(true);
    setScheduleMessage('Gravando reagendamento...');
    try {
      await onReschedule(operation.id, operation.items, operation.date);
      localStorage.removeItem(storageKey);
      setPendingSchedule(null);
      setSelectedReviews([]);
      setScheduleMessage('Reagendamento confirmado na nuvem.');
    } catch (error) {
      setScheduleMessage('Confirmação indisponível: ' + String(error) + '. Tente novamente com a mesma operação ou recarregue para conferir as datas.');
    } finally { setScheduleBusy(false); }
  };
  const startReview = () => {
    const eligible = sessionQueue.filter(q => isReviewDue(getDate(q)));
    if (eligible.length > 0) {
      onStartReviewSession?.(eligible);
    }
  };

  return (
    <div className="ds-page space-y-6">
      <DS9SectionBox className="ds-panel space-y-6">
        <SectionTitle className="text-lg font-bold text-white">
          Revisão Espaçada (SRS)
        </SectionTitle>

        <p className="text-sm text-sky-200/75">
          Programação baseada nas datas reais de vencimento.
        </p>

        <div className="flex flex-wrap items-center gap-4 text-sm text-white">
          <fieldset className="w-full space-y-2">
            <legend>Matérias (nenhuma selecionada = todas)</legend>
            <div className="flex flex-wrap gap-2">
              {subjects.map(item => (
                <label key={item} className="flex items-center gap-2 rounded-lg border border-sky-400/20 px-3 py-2">
                  <DSInput type="checkbox" checked={selectedSubjects.includes(item)} onChange={() => setSelectedSubjects(old => old.includes(item) ? old.filter(x => x !== item) : [...old, item])} />{item}
                </label>
              ))}
              <DSButton type="button" className="rounded-lg border border-sky-400/30 px-3 py-2" onClick={() => setSelectedSubjects([])}>Todas</DSButton>
            </div>
          </fieldset>
          <label className="flex items-center gap-2"><DSInput type="checkbox" checked={onlyOverdue} onChange={e => setOnlyOverdue(e.target.checked)} /> Somente atrasadas</label>
          <label className="flex items-center gap-2">Quantidade por sessão:
            <DSSelect value={limit} onChange={e => setLimit(Number(e.target.value))} className="rounded px-3 py-2 bg-[#0b1833] border border-sky-400/20">
              {[5,10,20,30,50,100,1000000].map(n => <option key={n} value={n}>{n === 1000000 ? 'Todas' : n}</option>)}
            </DSSelect>
          </label>

          <label className="flex flex-wrap items-center gap-2 text-sm text-sky-100">Origem:
<DSSelect value={origin} onChange={event => setOrigin(event.target.value)} className="rounded px-3 py-2 bg-[#0b1833] border border-sky-400/20">
<option value="all">Todas as origens</option><option value="ai_generated">Geradas no app</option><option value="official">Oficiais</option><option value="manual">Autorais</option><option value="adapted">Adaptadas</option><option value="unknown">Não verificadas</option>
</DSSelect></label>
          <label className="flex items-center gap-2">
            Ciclo:
            <DSSelect
              value={cycle}
              onChange={event => setCycle(Number(event.target.value))}
              className="border border-sky-400/20 rounded px-3 py-2 bg-[#0b1833]/80"
            >
              <option value={0}>Todos os ciclos</option>
              {cycles.map(days => (
                <option key={days} value={days}>
                  {days} {days === 1 ? 'dia' : 'dias'}
                </option>
              ))}
            </DSSelect>
          </label>
        </div>

        <div className="ds-metrics">
          <DS9MetricBox className="ds-metric">
            <div className="ds-metric-label">Disponíveis para revisão</div>
            <div className="ds-metric-value text-emerald-300">{due.length}</div>
            <div className="ds-metric-caption">Questões prontas para responder</div>
          </DS9MetricBox>

          <DS9MetricBox className="ds-metric">
            <div className="ds-metric-label">Revisões futuras</div>
            <div className="ds-metric-value text-white">{future.length}</div>
            <div className="ds-metric-caption">Questões programadas</div>
          </DS9MetricBox>
        </div>

        <section className="rounded-lg border border-sky-400/30 p-4 space-y-3">
          <h3 className="font-bold">Antecipar ou adiar revisões</h3>
          <p className="text-sm">Selecione questões abaixo ou todas as questões dos filtros atuais. A nova data não altera o ciclo.</p>
          <div className="flex flex-wrap gap-3 items-center">
            <DSButton type="button" className="ds-primary" disabled={scheduleBusy || !!pendingSchedule || active.length > 1000} onClick={() => setSelectedReviews(active.map(q => q.id))}>Selecionar filtradas ({active.length})</DSButton>
            <DSButton type="button" className="ds-primary" disabled={scheduleBusy || !!pendingSchedule} onClick={() => setSelectedReviews([])}>Limpar seleção</DSButton>
            <label>Nova data <DSInput type="date" className="bg-[#0b1833] border rounded p-2" value={newDate} disabled={scheduleBusy || !!pendingSchedule} onChange={e => setNewDate(e.target.value)} /></label>
            <DSButton type="button" className="ds-primary" disabled={scheduleBusy || (!pendingSchedule && (!newDate || !selectedActive.length || selectedActive.length > 1000))} onClick={() => void submitSchedule()}>{pendingSchedule ? 'Repetir operação' : `Reagendar (${selectedActive.length})`}</DSButton>
          </div>
          <p role="status">{scheduleMessage}</p>
        </section>
        <section className="rounded-lg border border-sky-400/30 p-4 space-y-3">
          <h3>Histórico de reagendamentos</h3>
          <DSButton type="button" className="ds-primary" onClick={() => void loadHistory()}>Consultar histórico</DSButton>
          <p role="status">{historyMessage}</p>
          {history.map(row => <div key={row.id} className="text-sm border-b border-sky-400/20 py-2">{questions.find(q => q.id === row.question_id)?.subject ?? row.question_id}: {formatDate(Number(row.previous_review))} → {formatDate(Number(row.new_review))} · {formatDate(Date.parse(row.created_at))}</div>)}
        </section>
        <h3>Ciclos de revisão</h3>

        <div className="ds-cycle-grid">
          {cycles.map(days => {
            const items = filtered.filter(q => getCycle(q) === days);
            const available = items.filter(isDue);
            const upcoming = items
              .filter(q => !isDue(q))
              .sort((a, b) => getDate(a) - getDate(b));

            return (
              <DSButton
                key={days}
                type="button"
                onClick={() => setCycle(current => current === days ? 0 : days)}
                className={`ds-cycle-card text-left border cursor-pointer ${
                  cycle === days
                    ? 'bg-blue-600/25 border-blue-500/40 text-blue-200'
                    : 'bg-[#131c31]/70 border-sky-400/20 text-white'
                }`}
              >
                <div className="ds-cycle-title">
                  Ciclo {days} {days === 1 ? 'dia' : 'dias'}
                </div>

                <div className="ds-cycle-number text-white">
                  {available.length}
                </div>

                <div className="text-emerald-300">
                  Disponíveis
                </div>

                <div className="ds-metric-caption mt-2">
                  {upcoming.length} programadas para datas futuras
                </div>

                <div className="text-xs mt-2 opacity-80">
                  {upcoming.length > 0
                    ? `Próxima: ${formatDate(getDate(upcoming[0]))}`
                    : 'Sem revisão futura'}
                </div>
              </DSButton>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-white">
            {due.length} disponíveis | {overdue.length} atrasadas | {future.length} futuras
          </div>

          <DSButton
            type="button"
            onClick={startReview}
            disabled={scheduleBusy || !!pendingSchedule || sessionQueue.length === 0 || !onStartReviewSession}
            className="ds-primary ds-review-action"
          >
            Iniciar revisão ({sessionQueue.length})
          </DSButton>

          {/* EXP03_REVIEW_FILTER_EXPORT_V1 */}

          <ExportFooterPortal>

            <DSButton
              type="button"
              className="inline-flex w-auto items-center rounded-md border border-slate-500/25 px-2.5 py-1 text-xs font-normal text-slate-300 hover:bg-white/5 disabled:opacity-40"
              disabled={(onlyOverdue ? overdue : active).length === 0}
              onClick={() => {
                const items = onlyOverdue ? overdue : active;
                void import('../../services/exportReport')
                  .then(m => m.printQuestions(items, true))
                  .catch(error => uiNotify(String(error), 'error'));
              }}
            >
              PDF da agenda filtrada
            </DSButton>

            <DSButton
              type="button"
              className="inline-flex w-auto items-center rounded-md border border-slate-500/25 px-2.5 py-1 text-xs font-normal text-slate-300 hover:bg-white/5 disabled:opacity-40"
              disabled={eligibleDue.length === 0}
              onClick={() => {
                void import('../../services/exportReport')
                  .then(m => m.printQuestions(eligibleDue, true))
                  .catch(error => uiNotify(String(error), 'error'));
              }}
            >
              PDF das revisões disponíveis
            </DSButton>

            <DSButton
              type="button"
              className="inline-flex w-auto items-center rounded-md border border-slate-500/25 px-2.5 py-1 text-xs font-normal text-slate-300 hover:bg-white/5 disabled:opacity-40"
              disabled={sessionQueue.length === 0}
              onClick={() => {
                void import('../../services/exportReport')
                  .then(m => m.printQuestions(sessionQueue, true))
                  .catch(error => uiNotify(String(error), 'error'));
              }}
            >
              PDF das questões desta sessão
            </DSButton>

            <DSButton
              type="button"
              className="inline-flex w-auto items-center rounded-md border border-slate-500/25 px-2.5 py-1 text-xs font-normal text-slate-300 hover:bg-white/5 disabled:opacity-40"
              disabled={selectedActive.length === 0}
              onClick={() => {
                void import('../../services/exportReport')
                  .then(m => m.printQuestions(selectedActive, true))
                  .catch(error => uiNotify(String(error), 'error'));
              }}
            >
              PDF das questões marcadas
            </DSButton>

          </ExportFooterPortal>
        </div>
      </DS9SectionBox>

      <DS9SectionBox className="ds-panel space-y-6">
        <h3 className="font-bold text-white">
          Detalhamento por matéria
        </h3>

        {active.length === 0 && (
          <p className="text-sm text-sky-200/75">
            Nenhuma revisão programada com estes filtros.
          </p>
        )}

        {subjects
          .filter(item => selectedSubjects.length === 0 || selectedSubjects.includes(item))
          .map(item => {
            const items = active.filter(q => (q.subject || 'Geral') === item);
            if (items.length === 0) return null;

            const available = items.filter(isDue);
            const upcoming = items.filter(q => !isDue(q));

            return (
              <div key={item} className="border border-sky-400/20 rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-semibold text-white">{item}</span>
                  <span className="text-sm text-sky-200/75">
                    {available.length} disponíveis / {upcoming.length} futuras
                  </span>
                </div>

                {available.some(q => !onlyOverdue || formatDate(getDate(q)) !== formatDate(now)) && (
                  <DSButton
                    type="button"
                    onClick={() => {
                      const eligible = available.filter(q => isReviewDue(getDate(q)) && (!onlyOverdue || formatDate(getDate(q)) !== formatDate(Date.now()))).slice(0, limit);
                      if (eligible.length > 0) {
                        onStartReviewSession?.(eligible);
                      }
                    }}
                    className="px-3 py-2 rounded-lg bg-blue-600/25 border border-blue-500/40 text-blue-200 text-sm cursor-pointer"
                  >
                    Revisar somente {item} ({Math.min(limit, available.filter(q => !onlyOverdue || formatDate(getDate(q)) !== formatDate(now)).length)})
                  </DSButton>
                )}

                {items.map(q => (
                  <div key={q.id} className="flex flex-wrap justify-between gap-2 text-sm border-t border-sky-400/15 pt-2">
                    <span className="text-white">
                      <label className="flex items-center gap-2"><DSInput type="checkbox" disabled={scheduleBusy || !!pendingSchedule} checked={selectedReviews.includes(q.id)} onChange={e => setSelectedReviews(old => e.target.checked ? [...old, q.id] : old.filter(id => id !== q.id))} />
                      {q.article || 'Questão'} · Ciclo {getCycle(q)}d</label>
                    </span>

                    <DS11StatusIndicator className={isDue(q) ? 'text-emerald-300' : 'text-sky-200/75'}>
                      {isDue(q)
                        ? `Disponível — vencimento ${formatDate(getDate(q))}`
                        : `Programada para ${formatDate(getDate(q))}`}
                    </DS11StatusIndicator>
                  </div>
                ))}
              </div>
            );
          })}
      </DS9SectionBox>
    </div>
  );
}