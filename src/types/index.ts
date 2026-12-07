export type QuestionType = 'fill_blank' | 'true_false' | 'spot_error' | 'multiple_choice';
export type DifficultyLevel = 'Fácil' | 'Difícil' | 'Muito Difícil';

export interface QuestionPayload {
options?: string[];
blankAnswer?: string;
isTrue?: boolean;
wrongWord?: string;
rightWord?: string;
}

export interface Question {
id: string;
subject: string;
topic?: string;
subtopic?: string;
legislation: string;
article: string;
banca?: string;
exam_board?: string | null;
legislation_date: string;
last_checked_date?: string;
official_source?: string;
legislative_change_note?: string | null;
type: QuestionType;
prompt: string;
full_text: string;
explanation?: string;
payload: QuestionPayload;
active?: boolean;
created_at?: string;
}

export interface LawArticleItem {
id: string;
materia: string;
titulo_lei: string;
numero_artigo: string;
texto_artigo: string;
created_at?: string;
}

export interface SubjectItem {
id: string;
name: string;
description?: string;
}

export interface QuestionProgress {
question_id: string;
user_id?: string;
attempts: number;
correct_count: number;
lapses: number;
interval_days: number;
ease_factor?: number;
next_review: number;
last_reviewed_at?: number;
last_response_seconds?: number;
}

export interface QuestionReport {
id: string;
question_id: string;
reported_by?: string;
reason: string;
comment: string;
status: 'pending' | 'reviewing' | 'resolved';
created_at?: string;
}

export interface UserProfile {
id: string;
full_name?: string;
target_exam?: string;
xp: number;
streak_days: number;
best_streak_days?: number;
total_study_seconds: number;
last_study_date?: string | null;
is_admin?: boolean;
daily_question_goal?: number;
}

export interface AttemptLogItem {
id: string;
question_id: string;
article?: string;
is_correct: boolean;
response_seconds: number;
created_at: string;
}

export interface SessionAnswerRecord {
questionId: string;
choice: string;
isCorrect: boolean;
answeredAt: number;
responseSeconds: number;
}

export interface SessionSummary {
totalQuestions: number;
answeredCount: number;
unansweredCount: number;
correctCount: number;
wrongCount: number;
accuracyOnAnswered: number;
totalElapsedSeconds: number;
}
