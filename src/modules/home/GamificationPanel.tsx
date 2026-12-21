import { SectionTitle } from '../../components/ui/designSystem';
import { useMemo } from 'react';
import {
  Award,
  ShieldCheck,
  Star,
  Target,
  BookOpen
} from 'lucide-react';

import {
  buildLearningAchievements,
  estimateQuestionComplexity,
  getProgressiveLevel
} from '../../engines/gamificationEngine';

import type {
  AttemptLogItem,
  Question,
  UserProfile
} from '../../types';

interface Props {
  profile?: UserProfile | null;
  questions: Question[];
  attempts: AttemptLogItem[];
}

export function GamificationPanel({
  profile,
  questions,
  attempts
}: Props) {

  const data = useMemo(() => {

    const byQuestion = new Map(
      questions.map(q => [String(q.id),q])
    );

    const uniqueAttempts = new Map<string,AttemptLogItem>();

    for (const attempt of attempts) {
      if (attempt.id != null) {
        uniqueAttempts.set(String(attempt.id),attempt);
      }
    }

    const history = [...uniqueAttempts.values()]
      .sort((a,b) =>
        String(a.created_at ?? '').localeCompare(
          String(b.created_at ?? '')
        )
      );

    const latest = new Map<string,boolean>();
    const errors = new Set<string>();
    const recovered = new Set<string>();
    const difficultCorrect = new Set<string>();

    for (const attempt of history) {

      const id = String(attempt.question_id);
      const correct = attempt.is_correct === true;

      if (!correct) errors.add(id);

      if (correct && errors.has(id)) {
        recovered.add(id);
      }

      const question = byQuestion.get(id);

      if (
        correct &&
        question &&
        estimateQuestionComplexity(question) >= 4
      ) {
        difficultCorrect.add(id);
      }

      latest.set(id,correct);
    }

    const subjects = new Map<
      string,
      {
        name: string;
        total: number;
        answered: number;
        correct: number;
      }
    >();

    for (const q of questions) {

      const name = String(q.subject || 'Geral');

      const row = subjects.get(name) ?? {
        name,
        total: 0,
        answered: 0,
        correct: 0
      };

      row.total++;

      const result = latest.get(String(q.id));

      if (result !== undefined) {
        row.answered++;
        if (result) row.correct++;
      }

      subjects.set(name,row);
    }

    const rows = [...subjects.values()].map(row => {

      const accuracy = row.answered
        ? Math.round(100 * row.correct / row.answered)
        : 0;

      const coverage = row.total
        ? Math.round(100 * row.answered / row.total)
        : 0;

      const mastery =
        row.answered >= 30 && accuracy >= 85;

      return {
        ...row,
        accuracy,
        coverage,
        mastery
      };
    }).sort((a,b) => a.name.localeCompare(b.name));

    // Preserva o maior XP entre o perfil e a
    // regra historica utilizada pela HomePage.
    const historicalXp = history.reduce(
      (sum,a) => sum + (a.is_correct ? 20 : 10),
      0
    );

    const xp = Math.max(
      0,
      Number(profile?.xp ?? 0),
      historicalXp
    );

    const level = getProgressiveLevel(xp);

    const medals = buildLearningAchievements({
      distinct: latest.size,
      correctDistinct: [...latest.values()]
        .filter(Boolean).length,
      recovered: recovered.size,
      difficultCorrect: difficultCorrect.size,
      masteredSubjects: rows.filter(r => r.mastery).length,
      constitutionalMastery: rows.some(r =>
        r.mastery && /constitucional/i.test(r.name)
      ),
      xp
    });

    return {
      ...level,
      medals,
      rows,
      distinct: latest.size,
      recovered: recovered.size
    };

  },[profile,questions,attempts]);

  const unlocked = data.medals.filter(
    medal => medal.unlocked
  ).length;

  return (
    <section
      className="rounded-xl border border-sky-400/20 bg-[#0b1833]/80 p-5 space-y-5"
      aria-label="Gamificação"
    >

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ShieldCheck size={36} className="text-amber-300"/>
          <div>
            <SectionTitle className="text-lg font-bold text-white">
              Gamificação
            </SectionTitle>
            <p className="text-sm text-amber-300">
              {data.rank.title}
            </p>
            <div className="flex gap-1 mt-1">
              {Array.from({length:data.rank.stars},(_,i) => (
                <Star
                  key={i}
                  size={15}
                  className="text-amber-300 fill-amber-300"
                />
              ))}
            </div>
          </div>
        </div>

        <div className="text-right">
          <div className="text-xl font-bold text-white">
            Nível {data.level}
          </div>
          <div className="text-xs text-sky-200">
            {data.xp.toLocaleString('pt-BR')} XP
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between text-xs text-sky-100">
          <span>Progresso do nível</span>
          <span>
            {data.xpToNextLevel} XP para avançar
          </span>
        </div>

        <div className="h-3 rounded-full bg-sky-950 overflow-hidden">
          <div
            className="h-full bg-amber-400"
            style={{
              width: `${100 * data.xpInCurrentLevel / data.xpPerLevel}%`
            }}
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          ['Medalhas',`${unlocked}/${data.medals.length}`],
          ['Questões distintas',data.distinct],
          ['Erros recuperados',data.recovered]
        ].map(([label,value]) => (
          <div
            key={label}
            className="rounded-lg bg-[#081226] border border-sky-400/15 p-3"
          >
            <p className="text-xs text-sky-200">{label}</p>
            <p className="text-xl font-bold text-white">{value}</p>
          </div>
        ))}
      </div>

      <details className="rounded-lg border border-sky-400/20 p-3">
        <summary className="cursor-pointer font-semibold text-white">
          <Award size={16} className="inline mr-2 text-amber-300"/>
          Conquistas e critérios
        </summary>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-4">
          {data.medals.map(medal => (
            <article
              key={medal.id}
              className={
                'rounded-lg border p-3 space-y-2 ' +
                (medal.unlocked
                  ? 'border-amber-400/40 bg-amber-950/20'
                  : 'border-slate-600/40 bg-[#081226]')
              }
            >
              <Award
                size={26}
                className={
                  medal.unlocked
                    ? 'text-amber-300'
                    : 'text-slate-500'
                }
              />

              <h3 className="text-sm font-semibold text-white">
                {medal.title}
              </h3>

              <p className="text-xs text-sky-200">
                {medal.howToUnlock}
              </p>

              <p className="text-xs text-slate-300">
                {medal.progressLabel}
              </p>

              <p className="text-xs">
                {medal.unlocked
                  ? 'Critério atingido'
                  : 'Em desenvolvimento'}
              </p>
            </article>
          ))}
        </div>
      </details>

      <details className="rounded-lg border border-sky-400/20 p-3">
        <summary className="cursor-pointer font-semibold text-white">
          <Target size={16} className="inline mr-2 text-sky-300"/>
          Evolução por matéria
        </summary>

        <div className="space-y-4 mt-4">
          {data.rows.map(row => (
            <div key={row.name} className="space-y-2">
              <div className="flex justify-between gap-2">
                <strong className="text-sm text-white">
                  {row.name}
                </strong>
                <span className="text-xs text-sky-200">
                  {row.answered ? `${row.accuracy}%` : 'Sem respostas'}
                </span>
              </div>

              <div className="h-2 rounded-full bg-sky-950 overflow-hidden">
                <div
                  className="h-full bg-sky-400"
                  style={{width:`${row.accuracy}%`}}
                />
              </div>

              <p className="text-xs text-sky-200">
                Cobertura: {row.coverage}% ·
                {' '}{row.answered}/{row.total} questões
              </p>

              <p className="text-xs text-slate-300">
                {row.mastery
                  ? 'Critério de domínio atingido'
                  : 'Domínio: 85% de acertos e 30 questões distintas'}
              </p>
            </div>
          ))}
        </div>
      </details>

      <details className="rounded-lg border border-sky-400/20 p-3">
        <summary className="cursor-pointer font-semibold text-white">
          <BookOpen size={16} className="inline mr-2 text-sky-300"/>
          Complexidade e regras de XP
        </summary>

        <div className="mt-3 text-xs text-sky-200 space-y-2">
          <p>Muito fácil: 10 XP por acerto.</p>
          <p>Fácil: 15 XP por acerto.</p>
          <p>Intermediária: 20 XP por acerto.</p>
          <p>Difícil: 30 XP por acerto.</p>
          <p>Muito difícil: 40 XP por acerto.</p>
          <p>Erro com tentativa válida: 3 XP.</p>
          <p>
            Classificação automática preliminar.
            A complexidade jurídica exige confirmação.
          </p>
          <p>
            O XP histórico está preservado.
            As novas recompensas dependem da integração transacional.
          </p>
        </div>
      </details>

      <p className="text-xs text-slate-400">
        Evolução acadêmica individual, sem perda de XP por descanso.
        Conquistas calculadas a partir dos registros disponíveis.
      </p>

    </section>
  );
}