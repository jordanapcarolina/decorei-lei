export type StudyMode = 'estudar' | 'revisao' | 'simulado';
export type SimuladoSubmode = 'treinamento' | 'prova';

export interface LexQuestionContext {
  mode: StudyMode;
  simuladoSubmode?: SimuladoSubmode;
  simuladoFinished?: boolean;
  hasAnsweredCurrentQuestion: boolean;
  subject?: string;
  topic?: string;
  subtopic?: string;
  lawReference?: string;
  articleText?: string;
  statement: string;
  options?: string[];
  correctAnswer?: string;
  userAnswer?: string;
  rationale?: string;
  banca?: string;
}

export interface LexChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  providerUsed?: 'gemini' | 'groq';
  createdAt: string;
}
