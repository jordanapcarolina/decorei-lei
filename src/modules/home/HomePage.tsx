import type { GamificationSummary } from '../../engines/gamificationEngine';
import type { AppRouteKey } from '../../components/layout/MainLayout';
import type { UserProfile } from '../../types';

interface HomePageProps {
profile: UserProfile | null;
gamification: GamificationSummary;
totalQuestions: number;
totalAttempts: number;
overallAccuracy: number;
onNavigate: (route: AppRouteKey) => void;
}

export function HomePage({
profile,
gamification,
totalQuestions,
totalAttempts,
overallAccuracy,
onNavigate,
}: HomePageProps) {
return (
<div className="space-y-6">
  <section className="bg-white rounded-xl border border-slate-200 p-6">
    <h2 className="text-xl font-bold text-slate-900">
      Olá, {profile?.full_name || 'Estudante'}
    </h2>
    <p className="text-sm text-slate-600 mt-1">
      Foco: {profile?.target_exam || 'Concursos Públicos & Legislação'}
    </p>

    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5">
      <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
        <div className="text-xs text-slate-500">Nível &amp; XP</div>
        <div className="text-lg font-bold text-slate-900">
          Nv. {gamification.level} ({gamification.xp} XP)
        </div>
      </div>
      <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
        <div className="text-xs text-slate-500">Sequência</div>
        <div className="text-lg font-bold text-slate-900">
          {profile?.streak_days ?? 0} dias
        </div>
      </div>
      <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
        <div className="text-xs text-slate-500">Questões Ativas</div>
        <div className="text-lg font-bold text-slate-900">{totalQuestions}</div>
      </div>
      <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
        <div className="text-xs text-slate-500">Aproveitamento</div>
        <div className="text-lg font-bold text-slate-900">
          {overallAccuracy}% ({totalAttempts} resp.)
        </div>
      </div>
    </div>
  </section>

  <section className="bg-white rounded-xl border border-slate-200 p-6">
    <h3 className="text-base font-semibold text-slate-900 mb-3">Acesso rápido</h3>
    <div className="flex flex-wrap gap-3">
      <button
        type="button"
        onClick={() => onNavigate('study')}
        className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer"
      >
        Iniciar Estudo
      </button>
      <button
        type="button"
        onClick={() => onNavigate('review')}
        className="px-4 py-2 rounded-lg bg-slate-100 text-slate-800 text-sm font-medium hover:bg-slate-200 cursor-pointer"
      >
        Revisão Espaçada (SRS)
      </button>
      <button
        type="button"
        onClick={() => onNavigate('simulados')}
        className="px-4 py-2 rounded-lg bg-slate-100 text-slate-800 text-sm font-medium hover:bg-slate-200 cursor-pointer"
      >
        Simulados
      </button>
      <button
        type="button"
        onClick={() => onNavigate('laws')}
        className="px-4 py-2 rounded-lg bg-slate-100 text-slate-800 text-sm font-medium hover:bg-slate-200 cursor-pointer"
      >
        Lei Seca
      </button>
    </div>
  </section>
</div>
);
}
