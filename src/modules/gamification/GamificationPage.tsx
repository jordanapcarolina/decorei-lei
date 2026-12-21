import { ContentPanel as DS11ContentPanel } from "../../components/ui/designSystem";

import { Button as DSButton, Input as DSInput, Select as DSSelect } from "../../components/ui/designSystem";
import { PageTitle, SectionTitle } from '../../components/ui/designSystem';
import { uiConfirm } from '../../components/ui/dialogs';
import { SubjectEvolutionPanel } from './SubjectEvolutionPanel';
import { ExportFooterPortal } from '../../components/ExportFooterPortal';

import { useEffect,useState } from 'react';
import { Award,Star,ShieldCheck,Target,History } from 'lucide-react';

import {
  loadXpHistory,
  loadGoalHistory,
  saveLearningGoal,
  removeLearningGoal,
  type GamificationData,
  type RemoteGoal,
  type XpEvent
} from '../../services/gamificationService';

interface Props {
  userId:string;
  data:GamificationData | null;
  loading:boolean;
  error:string;
  refresh:() => Promise<void>;
  subjects:string[];
}

const goalTypes = [
  ['distinct_questions','Questões distintas'],
  ['scheduled_reviews','Revisões programadas'],
  ['law_articles','Artigos de legislação lidos'],
  ['flashcards','Flashcards dominados'],
  ['simulations','Simulados'],
  ['accuracy','Precisão (%)'],
  ['recovered_errors','Recuperação de erros']
];

const initialGoal = {
  title:'',
  goal_type:'distinct_questions',
  subject:null as string | null,
  period_type:'weekly',
  target:10
};

const panelClass =
  'rounded-xl border border-sky-400/20 bg-[#0b1833]/80 p-4 space-y-3';

const buttonClass =
  'rounded-lg border border-sky-400/25 px-3 py-2 text-sm hover:bg-sky-900/30 disabled:opacity-50';

const inputClass =
  'w-full rounded-lg border border-slate-600 bg-[#081226] p-2 text-sm text-white';

export function GamificationPage({
  userId,data,loading,error,refresh,subjects
}:Props) {
  const [tab,setTab] = useState('medals');
  const [filter,setFilter] = useState('all');
  const [category,setCategory] = useState('all');
  const [events,setEvents] = useState<XpEvent[]>([]);
  const [goalHistory,setGoalHistory] = useState<
    Awaited<ReturnType<typeof loadGoalHistory>>
  >([]);
  const [goal,setGoal] = useState(initialGoal);
  const [editing,setEditing] = useState<string|null>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [offset,setOffset] = useState(0);

  const [achievementNotice,setAchievementNotice] =
    useState<{
      userId:string;
      titles:string[];
    } | null>(null);

  useEffect(() => {

    if (!data) return;

    const key =
      'decorei:gamification:seen-achievements:v1:'+userId;

    const unlocked =
      data.achievements.achievements.filter(
        item=>item.unlocked
      );

    try {

      const raw = localStorage.getItem(key);

      if (raw === null) {

        localStorage.setItem(
          key,
          JSON.stringify(unlocked.map(item=>item.id))
        );

        return;

      }

      const previous:unknown = JSON.parse(raw);

      if (!Array.isArray(previous)) return;

      const seen = new Set<string>(
        previous.filter(
          (id:unknown):id is string =>
            typeof id === 'string'
        )
      );

      const recent = unlocked.filter(
        item=>!seen.has(item.id)
      );

      if (!recent.length) return;

      for (const item of recent) {
        seen.add(item.id);
      }

      localStorage.setItem(
        key,
        JSON.stringify(Array.from(seen))
      );

      setAchievementNotice(current=>({

        userId,

        titles:Array.from(new Set([

          ...(current?.userId === userId
            ? current.titles
            : []),

          ...recent.map(item=>item.title)

        ]))

      }));

    } catch {

      // Falhas locais nao alteram conquistas
      // persistidas no Supabase.

    }

  },[data,userId]);

  useEffect(() => {
    void refresh();
  },[refresh]);

  useEffect(() => {
    let active = true;

    if (tab === 'history') {
      void loadXpHistory(userId,offset)
        .then(rows => {
          if (active) setEvents(rows);
        })
        .catch(e => {
          if (active) setMessage(String(e.message ?? e));
        });
    }

    if (tab === 'goals') {
      void loadGoalHistory(userId)
        .then(rows => {
          if (active) setGoalHistory(rows);
        })
        .catch(e => {
          if (active) setMessage(String(e.message ?? e));
        });
    }

    return () => {active = false;};

  },[tab,userId,offset,data]);

  async function saveGoal() {
    setBusy(true);
    setMessage('');

    try {
      await saveLearningGoal(
        userId,
        goal,
        editing ?? undefined
      );

      setGoal(initialGoal);
      setEditing(null);
      await refresh();
      setMessage('Meta salva.');
    } catch(e) {
      setMessage(String((e as {message?:string})?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  function editGoal(item:RemoteGoal) {
    setEditing(item.id);

    setGoal({
      title:item.title,
      goal_type:item.goal_type,
      subject:item.subject,
      period_type:item.period_type,
      target:Number(item.target)
    });
  }

  async function deleteGoal(id:string) {
    if (!(await uiConfirm('Arquivar esta meta?'))) return;

    setBusy(true);

    try {
      await removeLearningGoal(userId,id);
      await refresh();
      setMessage('Meta arquivada. Histórico preservado.');
    } catch(e) {
      setMessage(String((e as {message?:string})?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  const summary = data?.summary;
  const medals = data?.achievements.achievements ?? [];

  const categories = [...new Set(
    medals.map(item => item.category)
  )];

  const categoryNames:Record<string,string> = {
    learning:'Aprendizagem',
    recovery:'Recuperação',
    complexity:'Complexidade',
    mastery:'Domínio',
    accuracy:'Precisão',
    retention:'Retenção',
    simulation:'Simulados',
    legislation:'Legislação'
  };

  const visibleMedals = medals.filter(item =>
    (category === 'all' || item.category === category) &&
    (
      filter === 'all' ||
      (filter === 'unlocked' && item.unlocked) ||
      (filter === 'locked' && !item.unlocked)
    )
  );

  return (
    <div className="space-y-4 text-sky-50">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <PageTitle className="text-xl font-bold">Gamificação</PageTitle>
          <p className="text-xs text-sky-200">
            Evolução individual da aprendizagem jurídica
          </p>
        </div>

        <DSButton
          type="button"
          className={buttonClass}
          disabled={loading}
          onClick={() => void refresh()}
        >
          {loading ? 'Atualizando...' : 'Atualizar'}
        </DSButton>
      </header>

      {error && (
        <p role="alert" className="text-sm text-amber-300">
          Não foi possível sincronizar: {error}
        </p>
      )}

      {message && (
        <p role="status" className="text-sm text-sky-200">
          {message}
        </p>
      )}

      {summary ? (
        <DS11ContentPanel className={panelClass}>
          <div className="flex items-center gap-4">
            <ShieldCheck size={48} className="text-amber-300"/>

            <div className="flex-1">
              <p className="text-xs text-sky-200">Patente</p>
              <h2 className="text-lg font-bold text-amber-300">
                {summary.rank}
              </h2>

              <div className="flex gap-1">
                {Array.from({length:summary.stars},(_,i) => (
                  <Star
                    key={i}
                    size={15}
                    className="fill-amber-300 text-amber-300"
                  />
                ))}
              </div>
            </div>

            <div className="text-right">
              <p className="text-lg font-bold">
                Nível {summary.level}
              </p>
              <p>{summary.xp.toLocaleString('pt-BR')} XP</p>
            </div>
          </div>

          <div className="h-3 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-amber-400"
              style={{
                width:`${Math.min(100,Math.max(0,
                  100 * summary.xpInCurrentLevel /
                  Math.max(1,summary.xpPerLevel)
                ))}%`
              }}
            />
          </div>

          <p className="text-xs text-sky-200">
            {summary.xpToNextLevel} XP para o próximo nível
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[
              ['XP histórico',summary.legacyXp],
              ['XP por aprendizagem',summary.earnedXp],
              ['Medalhas',`${medals.filter(m=>m.unlocked).length}/${medals.length}`]
            ].map(([label,value]) => (
              <div key={label} className="rounded-lg bg-[#081226] p-3">
                <p className="text-xs text-sky-200">{label}</p>
                <p className="text-lg font-bold">{value}</p>
              </div>
            ))}
          </div>
        </DS11ContentPanel>
      ) : (
        <p className="text-sm text-sky-200">
          {loading
            ? 'Carregando progresso...'
            : 'Saldo remoto ainda não disponível.'}
        </p>
      )}

      <nav className="flex flex-wrap gap-2">
        {[
          ['medals','Medalhas'],
          ['subjects','Evolução por matéria'],
          ['goals','Metas'],
          ['history','Histórico de XP'],
          ['rules','Regras']
        ].map(([id,label]) => (
          <DSButton
            key={id}
            type="button"
            className={buttonClass + (
              tab === id ? ' bg-sky-900/40' : ''
            )}
            aria-pressed={tab === id}
            onClick={() => {
              setTab(id);
              setMessage('');
            }}
          >
            {label}
          </DSButton>
        ))}
      </nav>

      {achievementNotice?.userId === userId &&
        achievementNotice.titles.length > 0 && (

        <section
          role="status"
          aria-live="polite"
          className="rounded-lg border border-sky-400/20 p-3 text-sm"
        >

          <div className="flex items-center justify-between gap-2">

            <strong>Novas conquistas</strong>

            <DSButton
              type="button"
              onClick={()=>setAchievementNotice(null)}
              className="text-xs opacity-70"
            >
              Dispensar
            </DSButton>

          </div>

          <p className="mt-1">
            {achievementNotice.titles.join(' · ')}
          </p>

        </section>

      )}

      <ExportFooterPortal>
        <DSButton
          type="button"
          className={buttonClass}
          onClick={()=>{
            void printGamificationReport(userId)
              .catch(e=>setMessage(String(e.message ?? e)));
          }}
        >
          Exportar gamificação
        </DSButton>
      </ExportFooterPortal>

      {tab === 'subjects' && (
        <SubjectEvolutionPanel
          key={userId}
          userId={userId}
          revision={data}
        />
      )}

      {tab === 'medals' && (
        <DS11ContentPanel className={panelClass}>
          <h2 className="font-bold">
            <Award className="inline mr-2" size={18}/>
            Conquistas
          </h2>

          <div className="grid sm:grid-cols-2 gap-2">
            <DSSelect
              aria-label="Situação das medalhas"
              className={inputClass}
              value={filter}
              onChange={e=>setFilter(e.target.value)}
            >
              <option value="all">Todas</option>
              <option value="unlocked">Conquistadas</option>
              <option value="locked">Em desenvolvimento</option>
            </DSSelect>

            <DSSelect
              aria-label="Categoria"
              className={inputClass}
              value={category}
              onChange={e=>setCategory(e.target.value)}
            >
              <option value="all">Todas as categorias</option>
              {categories.map(c=>(
                <option key={c} value={c}>
                  {categoryNames[c] ?? c}
                </option>
              ))}
            </DSSelect>
          </div>

          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {visibleMedals.map(item=>(
              <article
                key={item.id}
                className={
                  'rounded-lg border p-3 space-y-2 ' +
                  (item.unlocked
                    ? 'border-amber-400/40'
                    : 'border-slate-700')
                }
              >
                <Award
                  size={30}
                  className={item.unlocked
                    ? 'text-amber-300'
                    : 'text-slate-500'}
                />

                <h3 className="font-semibold">{item.title}</h3>

                <p className="text-xs text-sky-200">
                  {item.description}
                </p>

                <p className="text-xs">
                  {Number(item.value).toFixed(
                    item.category === 'accuracy' ? 1 : 0
                  )}/{item.target}
                  {item.category === 'accuracy' ? '%' : ''}
                </p>

                {item.minimumSample > 0 && (
                  <p className="text-xs text-slate-400">
                    Amostra: {item.sample}/{item.minimumSample}
                  </p>
                )}

                <p className="text-xs text-slate-300">
                  {item.unlockedAt
                    ? `Reconhecida em ${new Date(item.unlockedAt).toLocaleDateString('pt-BR')}`
                    : 'Critério ainda não atingido'}
                </p>
              </article>
            ))}
          </div>
        </DS11ContentPanel>
      )}

      {tab === 'goals' && (
        <DS11ContentPanel className={panelClass}>
          <h2 className="font-bold">
            <Target className="inline mr-2" size={18}/>
            Metas opcionais
          </h2>

          <form
            className="grid sm:grid-cols-2 gap-3"
            onSubmit={e=>{
              e.preventDefault();
              void saveGoal();
            }}
          >
            <label className="text-xs">
              Nome
              <DSInput
                required
                maxLength={200}
                className={inputClass}
                value={goal.title}
                onChange={e=>setGoal({
                  ...goal,title:e.target.value
                })}
              />
            </label>

            <label className="text-xs">
              Tipo
              <DSSelect
                className={inputClass}
                value={goal.goal_type}
                onChange={e=>setGoal({
                  ...goal,
                  goal_type:e.target.value,
                  subject:e.target.value === 'simulations'
                    ? null : goal.subject
                })}
              >
                {goalTypes.map(([id,label])=>(
                  <option key={id} value={id}>{label}</option>
                ))}
              </DSSelect>
            </label>

            <label className="text-xs">
              Período
              <DSSelect
                className={inputClass}
                value={goal.period_type}
                onChange={e=>setGoal({
                  ...goal,period_type:e.target.value
                })}
              >
                <option value="daily">Diário</option>
                <option value="weekly">Semanal</option>
                <option value="monthly">Mensal</option>
                <option value="custom">Sem prazo</option>
              </DSSelect>
            </label>

            <label className="text-xs">
              Matéria
              <DSSelect
                className={inputClass}
                disabled={goal.goal_type === 'simulations'}
                value={goal.subject ?? ''}
                onChange={e=>setGoal({
                  ...goal,subject:e.target.value || null
                })}
              >
                <option value="">Todas</option>
                {subjects.map(s=>(
                  <option key={s} value={s}>{s}</option>
                ))}
              </DSSelect>
            </label>

            <label className="text-xs">
              Objetivo
              <DSInput
                required
                type="number"
                min={1}
                max={goal.goal_type === 'accuracy' ? 100 : undefined}
                className={inputClass}
                value={goal.target}
                onChange={e=>setGoal({
                  ...goal,target:Number(e.target.value)
                })}
              />
            </label>

            <div className="flex items-end gap-2">
              <DSButton
                type="submit"
                disabled={busy}
                className={buttonClass}
              >
                {editing ? 'Salvar alteração' : 'Criar meta'}
              </DSButton>

              {editing && (
                <DSButton
                  type="button"
                  className={buttonClass}
                  onClick={()=>{
                    setEditing(null);
                    setGoal(initialGoal);
                  }}
                >
                  Cancelar
                </DSButton>
              )}
            </div>
          </form>

          {(data?.goals ?? []).map(item=>(
            <article
              key={item.id}
              className="rounded-lg border border-slate-700 p-3 space-y-2"
            >
              <h3 className="font-semibold">{item.title}</h3>

              <p className="text-xs text-sky-200">
                {item.subject ?? 'Todas as matérias'}
              </p>

              <p className="text-sm">
                {item.available
                  ? `${item.currentValue}/${item.target}`
                  : 'Dados insuficientes'}
                {item.completed ? ' · Concluída' : ''}
              </p>

              <div className="flex gap-2">
                <DSButton
                  type="button"
                  className={buttonClass}
                  disabled={busy}
                  onClick={()=>editGoal(item)}
                >
                  Editar
                </DSButton>

                <DSButton
                  type="button"
                  className={buttonClass}
                  disabled={busy}
                  onClick={()=>void deleteGoal(item.id)}
                >
                  Arquivar
                </DSButton>
              </div>
            </article>
          ))}

          <details>
            <summary className="cursor-pointer">
              Histórico de metas concluídas
            </summary>

            {goalHistory.map(item=>(
              <p key={item.id} className="text-xs mt-2">
                {new Date(item.completed_at).toLocaleDateString('pt-BR')}
                {' · '}{item.achieved_value}/{item.target}
              </p>
            ))}
          </details>

          <p className="text-xs text-slate-400">
            Metas são opcionais. Pausas não retiram XP,
            níveis ou conquistas.
          </p>
        </DS11ContentPanel>
      )}

      {tab === 'history' && (
        <DS11ContentPanel className={panelClass}>
          <h2 className="font-bold">
            <History className="inline mr-2" size={18}/>
            Histórico de recompensas
          </h2>

          {events.length === 0 && (
            <p className="text-sm">Nenhum evento nesta página.</p>
          )}

          {events.map(item=>(
            <article
              key={item.id}
              className="flex justify-between gap-3 border-b border-slate-700/50 py-3"
            >
              <div>
                <p className="text-sm">{item.reason}</p>

                <p className="text-xs text-slate-400">
                  {item.subject ?? 'Geral'}
                  {' · '}
                  {new Date(item.created_at).toLocaleString('pt-BR')}
                </p>

                {item.complexity && (
                  <p className="text-xs">
                    Complexidade {item.complexity}/5
                  </p>
                )}
              </div>

              <strong className="text-amber-300">
                +{item.xp} XP
              </strong>
            </article>
          ))}

          <div className="flex gap-2">
            <DSButton
              type="button"
              className={buttonClass}
              disabled={offset === 0}
              onClick={()=>setOffset(v=>Math.max(0,v-50))}
            >
              Anterior
            </DSButton>

            <DSButton
              type="button"
              className={buttonClass}
              disabled={events.length < 50}
              onClick={()=>setOffset(v=>v+50)}
            >
              Próxima
            </DSButton>
          </div>
        </DS11ContentPanel>
      )}

      {tab === 'rules' && (
        <DS11ContentPanel className={panelClass}>
          <SectionTitle className="font-bold">Regras de aprendizagem</SectionTitle>

          {[
            ['Muito fácil',10],
            ['Fácil',15],
            ['Intermediária',20],
            ['Difícil',30],
            ['Muito difícil',40]
          ].map(([label,xp])=>(
            <div
              key={label}
              className="flex justify-between border-b border-slate-700/50 py-2"
            >
              <span>{label}</span>
              <strong>{xp} XP</strong>
            </div>
          ))}

          <p className="text-sm">Tentativa incorreta: 3 XP.</p>
          <p className="text-sm">Recuperação de erro: bônus de 10 XP.</p>
          <p className="text-sm">Revisão programada correta: bônus de 10 XP.</p>

          <p className="text-xs text-slate-400">
            Recompensas sujeitas às regras de elegibilidade
            e prevenção de duplicidade do servidor.
          </p>

          <p className="text-sm">
            Leitura registrada de artigo distinto: 5 XP.
          </p>

          <p className="text-sm">
            Flashcard dominado no ciclo de 30 dias: 5 XP.
          </p>

          <p className="text-xs text-slate-400">
            Cada artigo e flashcard elegível recebe
            sua recompensa uma única vez.
            Pausas não retiram XP ou conquistas.
          </p>
        </DS11ContentPanel>
      )}
    </div>
  );
}

const printGamificationReport = async (
  ...args: Parameters<
    typeof import('../../services/exportReport').printGamificationReport
  >
) => {
  const module = await import('../../services/exportReport');
  return module.printGamificationReport(...args);
};
