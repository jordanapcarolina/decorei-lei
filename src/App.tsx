import { useCallback, useEffect, useMemo, useState } from 'react';
import { MainLayout, type AppRouteKey } from './components/layout/MainLayout';
import type { GamificationSummary } from './engines/gamificationEngine';
import { AdminPage } from './modules/admin/AdminPage';
import { ErrorsPage } from './modules/errors/ErrorsPage';
import { HomePage } from './modules/home/HomePage';
import { LawsPage } from './modules/laws/LawsPage';
import { ReviewPage } from './modules/review/ReviewPage';
import { SimuladosPage } from './modules/simulados/SimuladosPage';
import { StudyPage } from './modules/study/StudyPage';
import { StatsPage } from './modules/stats/StatsPage';
import { loadStudyBootstrapData } from './services/studyDataService';
import type {
AttemptLogItem,
LawArticleItem,
Question,
QuestionProgress,
QuestionReport,
UserProfile,
} from './types';

function buildGamificationFromProfile(xp: number): GamificationSummary {
const safeXp = Math.max(0, xp);
const xpPerLevel = 100;
const level = Math.floor(safeXp / xpPerLevel) + 1;
const xpInCurrentLevel = safeXp % xpPerLevel;
const xpToNextLevel = xpPerLevel - xpInCurrentLevel;
return {
xp: safeXp,
level,
xpInCurrentLevel,
xpToNextLevel,
medals: [],
};
}

export function App() {
const [route, setRoute] = useState<AppRouteKey>('home');
const [questions, setQuestions] = useState<Question[]>([]);
const [lawArticles, setLawArticles] = useState<LawArticleItem[]>([]);
const [progressMap, setProgressMap] = useState<Record<string, QuestionProgress>>({});
const [profile, setProfile] = useState<UserProfile | null>(null);
const [attempts, setAttempts] = useState<AttemptLogItem[]>([]);
const [reports, setReports] = useState<QuestionReport[]>([]);
const [customQueue, setCustomQueue] = useState<Question[] | null>(null);

useEffect(() => {
let active = true;
loadStudyBootstrapData().then((data) => {
  if (!active) return;
  setQuestions(data.questions);
  setLawArticles(data.lawArticles);
  setProgressMap(data.progressMap);
  setProfile(data.profile);
  setAttempts(data.attempts);
  setReports(data.reports);
});
return () => {
  active = false;
};
}, []);

const gamification = useMemo(
() => buildGamificationFromProfile(profile?.xp ?? 0),
[profile]
);

const overallAccuracy = useMemo(() => {
if (attempts.length === 0) return 0;
const ok = attempts.filter((a) => a.is_correct).length;
return Math.round((ok / attempts.length) * 100);
}, [attempts]);

const handleQuestionAnswered = useCallback(
(question: Question, _choice: string, isCorrect: boolean, responseSeconds: number) => {
  const newAttempt: AttemptLogItem = {
    id: `${question.id}-${Date.now()}`,
    question_id: question.id,
    article: question.article,
    is_correct: isCorrect,
    response_seconds: responseSeconds,
    created_at: new Date().toISOString(),
  };
  setAttempts((prev) => [newAttempt, ...prev]);
  setProgressMap((prev) => {
    const current = prev[question.id];
    const nextAttempts = (current?.attempts ?? 0) + 1;
    const nextCorrect = (current?.correct_count ?? 0) + (isCorrect ? 1 : 0);
    const nextLapses = (current?.lapses ?? 0) + (isCorrect ? 0 : 1);
    return {
      ...prev,
      [question.id]: {
        question_id: question.id,
        attempts: nextAttempts,
        correct_count: nextCorrect,
        lapses: nextLapses,
        interval_days: isCorrect ? Math.max(7, (current?.interval_days ?? 1) * 2) : 1,
        next_review: Date.now() + (isCorrect ? 7 : 1) * 86_400_000,
        last_reviewed_at: Date.now(),
        last_response_seconds: responseSeconds,
      },
    };
  });
},
[]
);

const handleStartCustomStudy = useCallback((selected: Question[]) => {
setCustomQueue(selected);
setRoute('study');
}, []);

const studyQuestions = customQueue && customQueue.length > 0 ? customQueue : questions;

return (
<MainLayout activeRoute={route} onSelectRoute={setRoute}>
  {route === 'home' && (
    <HomePage
      profile={profile}
      gamification={gamification}
      totalQuestions={questions.length}
      totalAttempts={attempts.length}
      overallAccuracy={overallAccuracy}
      onNavigate={(nextRoute) => {
        if (nextRoute === 'study') setCustomQueue(null);
        setRoute(nextRoute);
      }}
    />
  )}

  {route === 'study' && (
    <StudyPage
      questions={studyQuestions}
      onQuestionAnswered={handleQuestionAnswered}
    />
  )}

  {route === 'review' && (
    <ReviewPage
      questions={questions}
      progressMap={progressMap}
      onStartReviewSession={handleStartCustomStudy}
    />
  )}

  {route === 'laws' && <LawsPage lawArticles={lawArticles} />}

  {route === 'simulados' && <SimuladosPage questions={questions} />}

  {route === 'errors' && (
    <ErrorsPage
      questions={questions}
      progressMap={progressMap}
      onPracticeErrors={handleStartCustomStudy}
    />
  )}

  {route === 'stats' && (
    <StatsPage
      questions={questions}
      progressMap={progressMap}
      attempts={attempts}
    />
  )}

  {route === 'admin' && (
    <AdminPage
      questions={questions}
      lawArticles={lawArticles}
      reports={reports}
    />
  )}
</MainLayout>
);
}

export default App;
