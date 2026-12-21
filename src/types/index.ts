export type QuestionType = 'fill_blank' | 'true_false' | 'spot_error' | 'multiple_choice';
export type DifficultyLevel = 'Fácil' | 'Difícil' | 'Muito Difícil';

export interface LegalDeviceReference {
  legislation: string;
  article: string;
  paragraph?: string;
  inciso?: string;
  alinea?: string;
  item?: string;
  topic?: string;
  subtopic?: string;
  lawVersion?: string;
  lawArticleId?: string;
  source?: string;
  verified?: boolean;
  role: 'primary' | 'complementary';
}

export interface LegalQuestionClassification {
  version: 1;
  status: 'pending' | 'identified' | 'verified' | 'review_required';
  subject: string;
  topic?: string;
  subtopic?: string;
  examBoard?: string;
  examYear?: number;
  devices: LegalDeviceReference[];
  classifiedAt?: string;
  classifiedBy?: 'ai' | 'manual';
}

export interface LexStoredAnalysis {
  version: 1;
  status: 'pending' | 'ready' | 'error' | 'review_required';
  analyzedAt?: string;
  provider?: 'gemini' | 'groq' | 'manual';
  correctLetter?: string;
  generalExplanation?: string;
  alternatives?: {
    letter: string;
    correct: boolean | null;
    explanation: string;
  }[];
  legalBasis?: string;
  bankTraps?: {
    description: string;
    originalExpression?: string;
    alteredExpression?: string;
    evidence: 'question_specific' | 'documented_pattern';
    source?: string;
  }[];
  deadlines?: {
    description: string;
    legalReference: string;
  }[];
  exceptions?: {
    description: string;
    legalReference: string;
  }[];
  articleText?: string;
  lawReference?: string;
  lawSource?: string;
  lawVersion?: string;
  lawVerified?: boolean;
  errorMessage?: string;
}

// QUESTION_VISUAL_ASSETS_V1
export interface QuestionVisualAsset {
  id: string;
  kind: 'image' | 'chart' | 'table' | 'formula' | 'pdf_crop';
  placement: 'statement' | 'option' | 'support_text';
  optionIndex?: number;
  storagePath?: string;
  sourcePage?: number;
  sourceRegion?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  order?: number;
  altText?: string;
  verified?: boolean;
}

export interface QuestionImportIntegrity {
  version: 1;
  status: 'pending' | 'complete' | 'review_required';
  issues: string[];
  checkedAt?: string;
  verifiedAt?: string;
}

export interface QuestionPayload {
  originalQuestionNumber?: number;
  sourceDocumentId?: string;
  sourcePageNumbers?: number[];
  visualAssets?: QuestionVisualAsset[];
  supportText?: string;
  supportTextId?: string;
  importIntegrity?: QuestionImportIntegrity;
  bancaAndYear?: string;
  originalAnswerIndex?: number;
  lexAnalysis?: LexStoredAnalysis;
  legalClassification?: LegalQuestionClassification;
options?: string[];
blankAnswer?: string;
isTrue?: boolean;
wrongWord?: string;
rightWord?: string;
  correctIndex?: number;
  answerConfirmed?: boolean;
  answerSource?: 'pdf' | 'ai' | 'manual' | 'pending';
  answerReason?: string;
}

export interface Question {
  question_origin?: 'unknown' | 'official' | 'ai_generated' | 'manual' | 'adapted';
  reference_board?: string | null;
  generated_at?: string | null;
  generation_batch_id?: string | null;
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
  // LAW_PERSISTED_STRUCTURE_V1
  legislative_hierarchy?: {
    level: string;
    label: string;
    title: string;
    offset: number;
  }[];
  source_order?: number | null;
  is_revoked?: boolean;

  // LAW_METADATA_V1
  law_identifier?: string | null;
  law_version?: string | null;
  official_source?: string | null;
  verified_at?: string | null;
  is_verified?: boolean;
  effective_date?: string | null;
  id: string;
  materia: string;
  titulo_lei: string;
  numero_artigo: string;
  texto_artigo: string;
  tema?: string | null;
  subtema?: string | null;
  arquivo_pdf_path?: string | null;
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

