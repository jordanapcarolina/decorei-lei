import { Button as DSButton } from "../../components/ui/designSystem";
import { SectionTitle } from '../../components/ui/designSystem';
// GAM04: painel completo movido para rota exclusiva
import { getProgressiveLevel } from '../../engines/gamificationEngine';
import { integratedMetrics } from '../../engines/integratedMetrics';
import { isReviewDue } from '../../engines/reviewSchedule';
import { useMemo, useEffect, useState } from 'react';
import { supabase } from '../../services/supabaseClient';
import type { AppRouteKey } from '../../components/layout/MainLayout';
import type { GamificationSummary } from '../../engines/gamificationEngine';
import type {
  AttemptLogItem,
  LawArticleItem,
  Question,
  QuestionProgress,
  UserProfile,
} from '../../types';

interface HomePageProps {
  profile?: UserProfile | null;
  gamification?: GamificationSummary;
  totalQuestions?: number;
  totalAttempts?: number;
  overallAccuracy?: number;
  questions?: Question[];
  progressMap?: Record<string, QuestionProgress>;
  attempts?: AttemptLogItem[];
  lawArticles?: LawArticleItem[];
  onNavigate?: (nextRoute: AppRouteKey) => void;
}

const SLOW_THRESHOLD_SECONDS = 90;

function toDayIndex(isoOrMs: string | number | undefined): number | null {
  if (!isoOrMs) return null;
  const date = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(date.getTime())) return null;
  const utcMidnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.floor(utcMidnight / 86_400_000);
}

// Mant?m a sequ?ncia com at? 1 dia sem estudo (gap <= 2 dias entre dias estudados);
// se ficar mais de 1 dia sem estudar, zera.
function computeStreakWithGraceDay(
  attempts: AttemptLogItem[],
  lawArticles: LawArticleItem[]
): number {
  const daySet = new Set<number>();

  for (const att of attempts) {
    const idx = toDayIndex(att.created_at);
    if (idx !== null) daySet.add(idx);
  }
  for (const art of lawArticles) {
    const idx = toDayIndex(art.created_at);
    if (idx !== null) daySet.add(idx);
  }

  if (daySet.size === 0) return 0;

  const sortedDays = Array.from(daySet).sort((a, b) => b - a);
  const todayIdx = toDayIndex(Date.now()) ?? sortedDays[0];
  const mostRecentDay = sortedDays[0];

  if (todayIdx - mostRecentDay > 2) return 0;

  let streak = 1;
  for (let i = 0; i < sortedDays.length - 1; i += 1) {
    const gap = sortedDays[i] - sortedDays[i + 1];
    if (gap <= 2) {
      streak += 1;
    } else {
      break;
    }
  }

  return streak;
}

// EDT28_GLOBAL_TIME_V1
function StudyTimePanel() {
  const [summary, setSummary] = useState<Record<string, number> | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let active = true;
    setBusy(true);
    setError('');
    setSummary(null);
    void (async () => {
      try {
        const { data: authData, error: authError } = await supabase.auth.getSession();
        if (authError || !authData.session) throw new Error('Sessao indisponivel.');
        const { data, error: rpcError } = await supabase.rpc('decorei_study_time_summary_v1');
        if (rpcError) throw new Error(rpcError.message);
        const keys = ['today_seconds','week_seconds','month_seconds','total_seconds','study_seconds','review_seconds','simulation_seconds','sessions'];
        if (!data || keys.some(key => data[key] == null || !Number.isFinite(Number(data[key])) || Number(data[key]) < 0)) throw new Error('Resposta de tempo invalida.');
        if (active) setSummary(Object.fromEntries(keys.map(key => [key, Number(data[key])])));
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Falha na consulta.');
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => { active = false; };
  }, [refresh]);
  const format = (seconds: number) => {
    const n = Math.floor(seconds);
    return `${Math.floor(n / 3600)}h ${String(Math.floor(n / 60) % 60).padStart(2, '0')}min ${String(n % 60).padStart(2, '0')}s`;
  };
  const cards = [ ['Hoje','today_seconds'], ['Semana','week_seconds'], ['Mes','month_seconds'], ['Acumulado','total_seconds'], ['Questoes','study_seconds'], ['Revisoes','review_seconds'], ['Simulados','simulation_seconds'], ['Sessoes','sessions'] ];
  return (
    <section className="bg-[#0b1833]/80 rounded-xl border border-sky-400/20 p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-white">Tempo de estudo registrado</h3>
        <DSButton type="button" disabled={busy} onClick={() => setRefresh(v => v + 1)} className="px-3 py-2 rounded-lg border border-sky-400/40 bg-sky-900/40 text-white text-xs disabled:opacity-40">Atualizar tempo</DSButton>
      </div>
      <p className="text-xs text-sky-200/75">Sessoes internas gravadas, inclusive sem vinculo ao edital. Nao inclui atividades externas.</p>
      {busy && <p role="status" className="text-sm">Consultando registros...</p>}
      {error && <p role="alert" className="text-sm text-amber-300">{error}</p>}
      {summary && <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map(([label,key]) => <div key={key} className="bg-[#081226]/70 border border-sky-400/20 rounded-lg p-3">
          <div className="text-xs text-sky-200">{label}</div>
          <div className="text-lg font-bold text-white">{key === 'sessions' ? summary[key] : format(summary[key])}</div>
        </div>)}
      </div>}
    </section>
  );
}

export function HomePage({

  gamification,
  totalQuestions = 0,
  overallAccuracy = 0,
  questions = [],
  progressMap = {},
  attempts = [],
  lawArticles = [],
  onNavigate,
}: HomePageProps) {
  const met01 = useMemo(()=>integratedMetrics(questions,progressMap,attempts),[questions,progressMap,attempts]);
  const metrics = useMemo(() => {
    const now = Date.now();
    const todayKey = new Date().toISOString().slice(0, 10);

    // Meta di?ria conta apenas quest?es respondidas hoje
    const todayAttempts = attempts.filter((a) =>
      String(a.created_at || '').startsWith(todayKey)
    ).length;

    const dailyGoalTarget = 20;
    const dailyGoalDone = Math.min(dailyGoalTarget, todayAttempts);
    const dailyGoalPct = Math.min(
      100,
      Math.round((dailyGoalDone / Math.max(1, dailyGoalTarget)) * 100)
    );

    const effectiveTotalQuestions = questions.length || totalQuestions;
    const answeredUniqueIds = new Set(Object.keys(progressMap));
    const pendingQuestions = Math.max(
      0,
      effectiveTotalQuestions - answeredUniqueIds.size
    );

    const overdueReviews = questions.map(q => progressMap[q.id]).filter(
      (p) => Boolean(p && p.attempts > 0 && isReviewDue(p.next_review, now))
    ).length;

    const attentionCount = Object.values(progressMap).filter((p) => {
      const hasErr = (p.lapses ?? 0) > 0 || (p.correct_count ?? 0) < (p.attempts ?? 0);
      const isSlow = Number(p.last_response_seconds ?? 0) >= SLOW_THRESHOLD_SECONDS;
      return hasErr || isSlow;
    }).length;

    const streakDays = computeStreakWithGraceDay(attempts, lawArticles);

    // XP por estudo (quest?es) e leis
    const totalXp = Math.max(
      0,
      gamification?.xp ?? 0
    );

    const progression = getProgressiveLevel(totalXp);
    const xpPerLevel = progression.xpPerLevel;
    const level = progression.level;
    const xpInLevel = progression.xpInCurrentLevel;
    const xpToNextLevel = progression.xpToNextLevel;

    // Evolu??o dos ?ltimos 7 dias
    const dayLabels = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const last7Days = Array.from({ length: 7 }, (_, idx) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - idx));
      const key = d.toISOString().slice(0, 10);
      const dayItems = attempts.filter((a) => String(a.created_at || '').startsWith(key));
      const ok = dayItems.filter((a) => a.is_correct).length;
      const pct = dayItems.length > 0 ? Math.round((ok / dayItems.length) * 100) : 0;
      return {
        key,
        label: dayLabels[d.getDay()],
        total: dayItems.length,
        pct,
      };
    });

    // Progresso por mat?ria (combina quest?es e leis salvas)
    const subjectMap = new Map<
      string,
      { subject: string; totalQ: number; answeredQ: number; lawsCount: number }
    >();

    for (const q of questions) {
      const subj = (q.subject || 'Geral').trim();
      const entry = subjectMap.get(subj) ?? {
        subject: subj,
        totalQ: 0,
        answeredQ: 0,
        lawsCount: 0,
      };
      entry.totalQ += 1;
      if (progressMap[q.id]?.attempts) {
        entry.answeredQ += 1;
      }
      subjectMap.set(subj, entry);
    }

    for (const art of lawArticles) {
      const subj = (art.materia || 'Legislação').trim();
      const entry = subjectMap.get(subj) ?? {
        subject: subj,
        totalQ: 0,
        answeredQ: 0,
        lawsCount: 0,
      };
      entry.lawsCount += 1;
      subjectMap.set(subj, entry);
    }

    const subjectRows = Array.from(subjectMap.values()).map((row) => {
      const pct =
        row.totalQ > 0
          ? Math.round((row.answeredQ / row.totalQ) * 100)
          : row.lawsCount > 0
          ? 100
          : 0;
      return { ...row, pct };
    });

    return {
      dailyGoalDone,
      dailyGoalTarget,
      dailyGoalPct,
      pendingQuestions,
      overdueReviews,
      attentionCount,
      streakDays,
      accuracy: overallAccuracy,
      materialsCount: lawArticles.length,
      totalXp,
      level,
      xpInLevel,
      xpToNextLevel,
      xpPerLevel,
      last7Days,
      subjectRows,
    };
  }, [
    attempts,
    gamification?.xp,
    lawArticles,
    overallAccuracy,

    progressMap,
    questions,
    totalQuestions,
  ]);

  return (
    <div className="ds-home space-y-5">
      <section className="ds-home-summary bg-[#0b1833]/80 rounded-xl border border-sky-400/20 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <SectionTitle className="text-lg font-bold text-white">Resumo do Dia</SectionTitle>
            <p className="text-sm text-sky-100/85">
              {metrics.materialsCount} material(is) de lei salvo(s)
              {gamification
                ? ` · ${metrics.totalXp} XP acumulados · Faltam ${metrics.xpToNextLevel} XP para o Nível ${metrics.level + 1}.`
                : ' · Saldo de XP ainda indisponível.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DSButton
              type="button"
              onClick={() => onNavigate?.('study')}
              className="px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer"
            >
              Iniciar questões
            </DSButton>
            <DSButton
              type="button"
              onClick={() => onNavigate?.('laws')}
              className="px-3.5 py-2.5 rounded-lg bg-[#0b1833]/80 hover:bg-[#081226]/70 text-white border border-sky-400/20 text-sm font-semibold cursor-pointer"
            >
              Ler leis ({metrics.materialsCount})
            </DSButton>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="min-w-0 bg-[#081226]/70 border border-sky-400/20 rounded-lg p-4 space-y-2 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2 text-xs font-semibold text-white">
              <span className="leading-snug">Meta diária (questões)</span>
              <span className="whitespace-nowrap shrink-0 text-sky-200">
                {metrics.dailyGoalDone}/{metrics.dailyGoalTarget} ({metrics.dailyGoalPct}%)
              </span>
            </div>
            <div className="w-full h-2.5 bg-sky-900/60 rounded-full overflow-hidden">
              <div
                className="h-full bg-sky-500 transition-all"
                style={{ width: `${metrics.dailyGoalPct}%` }}
              />
            </div>
          </div>

          <div className="min-w-0 bg-[#081226]/70 border border-sky-400/20 rounded-lg p-4 space-y-1 flex flex-col justify-between">
            <div className="text-xs font-semibold text-sky-200 leading-snug">Sequência de estudos</div>
            <div className="text-xl font-bold text-white whitespace-nowrap">
              {metrics.streakDays} {metrics.streakDays === 1 ? 'dia' : 'dias'}
            </div>
            <div className="text-[11px] text-sky-100/80 leading-snug">
              1 dia sem estudo mantém; +1 zera
            </div>
          </div>

          <div className="min-w-0 bg-[#081226]/70 border border-sky-400/20 rounded-lg p-4 space-y-2 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white leading-snug">XP acumulado</span>
              <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 bg-sky-500/25 border border-sky-400/45 text-white">
                Nível {gamification ? metrics.level : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs font-semibold text-sky-200">
              <span>Progresso</span>
              <span className="whitespace-nowrap">{gamification ? `${metrics.totalXp} XP` : "—"}</span>
            </div>
            <div className="w-full h-2.5 bg-sky-900/60 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all"
                style={{
                  width: `${gamification ? Math.min(100, Math.round((metrics.xpInLevel / metrics.xpPerLevel) * 100)) : 0}%`,
                }}
              />
            </div>
            <div className="text-[11px] text-sky-100/80 leading-snug">
              {gamification
                ? `${metrics.xpInLevel}/${metrics.xpPerLevel} XP para o Nível ${metrics.level + 1}`
                : 'Aguardando saldo remoto.'}
            </div>
          </div>
        </div>
        <div className="ds-home-shortcuts grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <DSButton
          type="button"
          onClick={() => onNavigate?.('study')}
          className="text-left bg-[#0b1833]/80 hover:bg-[#081226]/70 rounded-xl border border-sky-400/20 p-5 space-y-1 cursor-pointer"
        >
          <div className="text-xs font-semibold text-sky-200/75">Questões pendentes</div>
          <div className="text-2xl font-bold text-white">{metrics.pendingQuestions}</div>
          <div className="text-xs text-sky-300 font-medium">Ir para Estudar →</div>
        </DSButton>

        <DSButton
          type="button"
          onClick={() => onNavigate?.('review')}
          className="text-left bg-[#0b1833]/80 hover:bg-[#081226]/70 rounded-xl border border-sky-400/20 p-5 space-y-1 cursor-pointer"
        >
          <div className="text-xs font-semibold text-sky-200/75">Revisões vencidas</div>
          <div className="text-2xl font-bold text-white">{metrics.overdueReviews}</div>
          <div className="text-xs text-sky-300 font-medium">Ir para Revisão →</div>
        </DSButton>

        <DSButton
          type="button"
          onClick={() => onNavigate?.('errors')}
          className="text-left bg-[#0b1833]/80 hover:bg-[#081226]/70 rounded-xl border border-amber-400/35 p-5 space-y-1 cursor-pointer"
        >
          <div className="text-xs font-semibold text-amber-300">Pontos de atenção</div>
          <div className="text-2xl font-bold text-white">{metrics.attentionCount}</div>
          <div className="text-xs text-amber-300 font-medium">Abrir Caderno de Erros →</div>
        </DSButton>

        <DSButton
          type="button"
          onClick={() => onNavigate?.('stats')}
          className="text-left bg-[#0b1833]/80 hover:bg-[#081226]/70 rounded-xl border border-sky-400/20 p-5 space-y-1 cursor-pointer"
        >
          <div className="text-xs font-semibold text-sky-200/75">Desempenho</div>
          <div className="text-2xl font-bold text-white">{metrics.accuracy}%</div>
          <div className="text-xs text-sky-300 font-medium">Ver estatísticas →</div>
        </DSButton>
        </div>
      </section>

      

      <StudyTimePanel />
      <section className="rounded-xl border border-sky-400/20 p-4 text-sm"><strong>Indicadores de estudo</strong><p>Questões distintas: {met01.distinct}/{met01.bank} · Dias com respostas: {met01.days}/7 · Mediana: {met01.median===null?"—":`${met01.median}s`}</p><DSButton type="button" onClick={()=>onNavigate?.("stats")} className="underline">Ver métricas detalhadas</DSButton></section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0b1833]/80 rounded-xl border border-sky-400/20 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Evolução do Desempenho (7 dias)</h3>
            <span className="text-xs text-sky-200/75">Aproveitamento diário</span>
          </div>

          <div className="grid grid-cols-7 gap-2 items-end h-32 pt-4">
            {metrics.last7Days.map((day) => (
              <div key={day.key} className="flex flex-col items-center gap-1.5 h-full justify-end">
                <span className="text-[10px] font-semibold text-sky-100/85">{day.pct}%</span>
                <div className="w-full max-w-[28px] bg-sky-950/65 rounded-md h-20 flex items-end overflow-hidden border border-sky-400/20">
                  <div
                    className="w-full bg-emerald-500 transition-all"
                    style={{ height: `${Math.max(day.total > 0 ? 12 : 0, day.pct)}%` }}
                  />
                </div>
                <span className="text-[11px] font-medium text-sky-100/85">{day.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#0b1833]/80 rounded-xl border border-sky-400/20 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Progresso por Matéria</h3>
            <span className="text-xs text-sky-200/75">{metrics.subjectRows.length} disciplina(s)</span>
          </div>

          {metrics.subjectRows.length === 0 ? (
            <p className="text-xs text-sky-200/75 py-4">
              Nenhuma disciplina vinculada ainda. Assim que cadastrar leis ou questões, o progresso aparece aqui.
            </p>
          ) : (
            <div className="space-y-2.5">
              {metrics.subjectRows.map((row) => (
                <div key={row.subject} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">{row.subject}</span>
                    <span className="text-sky-100/85">
                      {row.totalQ > 0
                        ? `${row.answeredQ}/${row.totalQ} questões (${row.pct}%)`
                        : `${row.lawsCount} material(is) de lei`}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-sky-950/65 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all"
                      style={{ width: `${row.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    
      <section className="space-y-5 mt-2" aria-label="Estatísticas e Desempenho">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <SectionTitle className="text-xl font-bold tracking-tight text-white">Statistics</SectionTitle>
            <p className="text-xs text-sky-200/75">
              Acompanhe seu progresso, constância de estudo e domínio por disciplina.
            </p>
          </div>
          {onNavigate && (
            <div className="flex items-center gap-2">
              <DSButton
                type="button"
                onClick={() => onNavigate('study')}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 cursor-pointer"
              >
                Estudar agora
              </DSButton>
              <DSButton
                type="button"
                onClick={() => onNavigate('review')}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 cursor-pointer"
              >
                Revisar
              </DSButton>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-amber-950/35 border border-amber-500/25 p-4">
            <div className="text-xs text-amber-300/80 font-medium">Total de Tentativas</div>
            <div className="text-2xl font-bold text-amber-300 mt-1">{attempts.length}</div>
            <div className="text-[11px] text-sky-200/75 mt-1">
              {totalQuestions > 0 ? `${totalQuestions} questões no banco` : 'Questões respondidas'}
            </div>
          </div>

          <div className="rounded-2xl bg-emerald-950/35 border border-emerald-500/25 p-4">
            <div className="text-xs text-emerald-300/80 font-medium">Taxa de Acerto</div>
            <div className="text-2xl font-bold text-emerald-300 mt-1">{overallAccuracy}%</div>
            <div className="text-[11px] text-sky-200/75 mt-1">
              {attempts.filter((a) => a.is_correct).length} acertos registrados
            </div>
          </div>

          <div className="rounded-2xl bg-orange-950/30 border border-orange-500/25 p-4">
            <div className="text-xs text-orange-300/80 font-medium">Sequência de Dias</div>
            <div className="text-2xl font-bold text-orange-300 mt-1">{metrics.streakDays}d</div>
            <div className="text-[11px] text-sky-200/75 mt-1">
              {gamification
                ? `XP atual: ${metrics.totalXp} XP (Nv. ${metrics.level})`
                : 'XP atual: indisponível'}
            </div>
          </div>

          <div className="rounded-2xl bg-rose-950/30 border border-rose-500/25 p-4">
            <div className="text-xs text-rose-300/80 font-medium">Tempo Estimado</div>
            <div className="text-2xl font-bold text-rose-300 mt-1">
              {Math.max(1, Math.round((attempts.length * 75) / 60))} min
            </div>
            <div className="text-[11px] text-sky-200/75 mt-1">
              Baseado em {attempts.length} respostas
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-[#0f1626] border border-sky-400/20 p-5 flex flex-col justify-between">
            <div className="mb-3">
              <h3 className="text-sm font-semibold text-white">Status Distribution</h3>
              <p className="text-xs text-sky-200/75">Proporção de respostas corretas e incorretas</p>
            </div>
            <div className="flex items-center justify-center gap-6 py-2">
              {(() => {
                const total = Math.max(1, attempts.length);
                const correctCount = attempts.filter((a) => a.is_correct).length;
                const wrongCount = Math.max(0, attempts.length - correctCount);
                const pct = attempts.length > 0 ? Math.round((correctCount / total) * 100) : 0;
                const r = 42;
                const circ = 2 * Math.PI * r;
                const dashCorrect = (correctCount / total) * circ;
                return (
                  <>
                    <svg width="116" height="116" viewBox="0 0 116 116" className="-rotate-90">
                      <circle
                        cx="58"
                        cy="58"
                        r={r}
                        fill="none"
                        stroke="#1e293b"
                        strokeWidth="12"
                      />
                      <circle
                        cx="58"
                        cy="58"
                        r={r}
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="12"
                        strokeDasharray={`${dashCorrect} ${circ}`}
                      />
                    </svg>
                    <div className="space-y-1.5 text-xs">
                      <div className="text-2xl font-bold text-emerald-400">{pct}%</div>
                      <div className="text-white">Acertos: <strong>{correctCount}</strong></div>
                      <div className="text-sky-200/75">Erros: <strong>{wrongCount}</strong></div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          <div className="rounded-2xl bg-[#0f1626] border border-sky-400/20 p-5 flex flex-col justify-between">
            <div className="mb-3">
              <h3 className="text-sm font-semibold text-white">Últimos 7 Dias</h3>
              <p className="text-xs text-sky-200/75">Evolução diária de questões respondidas</p>
            </div>
            <div className="grid grid-cols-7 gap-2 items-end h-32 pt-4">
              {metrics.last7Days.map((day, idx) => {
                const maxVal = Math.max(1, ...metrics.last7Days.map((d) => d.total || 0));
                const hPct = Math.max(12, Math.round(((day.total || 0) / maxVal) * 100));
                return (
                  <div key={idx} className="flex flex-col items-center gap-1 h-full justify-end">
                    <span className="text-[10px] text-sky-200/75">{day.total ?? 0}</span>
                    <div
                      className="w-full max-w-[24px] rounded-t-md bg-emerald-500/80"
                      style={{ height: `${hPct}%` }}
                    />
                    <span className="text-[11px] text-sky-200/75">{day.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
      <section className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-sky-400/10 bg-[#0b1833]/40 px-3 py-1.5">
  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
    <span className="font-medium text-slate-300">
      Gamificação
    </span>
    <span className="text-slate-600">·</span>
    <span>Nível {gamification?.level ?? "—"}</span>
    <span className="text-slate-600">·</span>
    <span>
      {gamification?.medals.filter(m => m.unlocked).length ?? "—"} conquistas
    </span>
  </div>
  <DSButton
    type="button"
    className="text-[11px] text-sky-300/80 hover:text-sky-200"
    onClick={() => onNavigate?.('gamification')}
  >
    Ver evolução →
  </DSButton>
</section>


</div>
  );
}
