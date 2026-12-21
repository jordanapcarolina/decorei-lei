import { StatusBox as DS11StatusBox } from "../../components/ui/designSystem";

import { Button as DSButton, Textarea as DSTextarea } from "../../components/ui/designSystem";
import { SectionTitle } from '../../components/ui/designSystem';
/* QUESTION_VISUAL_RENDER_V1 */
import { QuestionVisualContent, getVisualAssetKey, type VisualLoadStatus } from './QuestionVisualContent';
import { getStoredAlternativeComment } from '../../utils/lexStoredContent';
import { useState, useEffect, useCallback } from 'react';
import type { Question } from '../../types';
import { askLexStudium } from '../../services/lexStudiumService';
import type { LexQuestionAnalysis } from '../../services/lexStudiumService';

interface QuestionCardProps {
  question: Question;
  selectedChoice: string | null;
  isAnswered: boolean;
  revealCorrection?: boolean;
  resultReview?: boolean;
  onSelectChoice: (choice: string) => void;
  onConfirmChoice: (choice: string, isCorrect: boolean) => void;
  onOpenTutor?: (question: Question) => void;
  errorNote?: string;
  onSaveErrorNote?: (question: Question, note: string) => void;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'tutor';
  text: string;
}

const LEX_COMMANDS = [
  'LEX, EXPLICAR',
  'LEX, APROFUNDAR',
  'LEX, MODO LÚDICO',
  'LEX, COMPARAR',
  'LEX, LEI SECA',
  'LEX, CORRIGIR',
];


const NOTES_STORAGE_KEY = 'decorei-lei:error-notes:v1';

function readStoredNote(questionId: string): string {
  try {
    const raw = localStorage.getItem(NOTES_STORAGE_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as Record<string, string>;
    return typeof parsed[questionId] === 'string' ? parsed[questionId] : '';
  } catch {
    return '';
  }
}

function writeStoredNote(questionId: string, note: string): void {
  try {
    const raw = localStorage.getItem(NOTES_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    const trimmed = note.trim();
    if (trimmed) {
      parsed[questionId] = note;
    } else {
      delete parsed[questionId];
    }
    localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignora falhas de armazenamento em modos restritos
  }
}

export function QuestionCard(props: QuestionCardProps) {
  return <QuestionCardInner key={props.question.id} {...props} />;
}

function QuestionCardInner({
  question,
  selectedChoice,
  isAnswered,
  revealCorrection = true,
  resultReview = false,
  onSelectChoice,
  onConfirmChoice,

  errorNote = '',
  onSaveErrorNote,
}: QuestionCardProps) {
  const [cardTab, setCardTab] = useState<'question' | 'comment'>('question');
  const [activeAuxTab, setActiveAuxTab] = useState<'none' | 'tutor' | 'note' | 'comment' | 'pegadinhas' | 'lei_seca' | 'prazos'>('none');
  const [noteDraft, setNoteDraft] = useState<string>(errorNote || readStoredNote(question.id));
  const [noteSavedFeedback, setNoteSavedFeedback] = useState<boolean>(false);
  const [chatInput, setChatInput] = useState<string>('');
  const [chatMessages, setChatMessages] = useState<ChatTurn[]>([]);
  const [analysis, setAnalysis] = useState<LexQuestionAnalysis | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);

  // LEX_COLLAPSIBLE_V1
  const [lexExpanded, setLexExpanded] = useState(false);

  useEffect(() => {
    setLexExpanded(false);
  }, [question.id]);
  const [analysisError, setAnalysisError] = useState('');

  useEffect(() => {
    setCardTab('question');
    setActiveAuxTab('tutor');
    setNoteDraft(errorNote || readStoredNote(question.id));
    setNoteSavedFeedback(false);
    setChatMessages([
      {
        id: `intro-${question.id}`,
        role: 'tutor',
        text: `Olá! Sou o LEX STUDIUM. Seu assistente de estudos jurídicos. Escolha um comando abaixo ou envie sua dúvida. Estou aqui para ajudar você a entender a questão e sua fundamentação legal.`,
      },
    ]);
  }, [question.id, question.legislation, question.article, errorNote]);

  const choices =
    question.type === 'true_false'
      ? ['Verdadeiro', 'Falso']
      : question.payload.options && question.payload.options.length > 0
        ? question.payload.options
        : ['Alternativa A', 'Alternativa B', 'Alternativa C', 'Alternativa D'];

  const savedCorrectIndex = Number.isInteger(question.payload.correctIndex)
    ? Number(question.payload.correctIndex)
    : -1;

  const hasSavedConfirmedAnswer =
    question.payload.answerConfirmed === true &&
    savedCorrectIndex >= 0 &&
    savedCorrectIndex < choices.length;

  useEffect(() => {
    setAnalysis(null);
    setAnalysisLoading(false);
    setAnalysisError(
      hasSavedConfirmedAnswer
        ? ''
        : 'Questão pendente de confirmação do gabarito no cadastro.'
    );
  }, [question.id, hasSavedConfirmedAnswer]);
  const correctIndex = hasSavedConfirmedAnswer
    ? savedCorrectIndex
    : analysis?.isConfirmed
      ? analysis.correctLetter.charCodeAt(0) - 65
      : -1;
    // CHOICE_IDENTITY_V1
  const usePositionalChoices =
    Boolean(question.payload?.visualAssets?.length) ||
    choices.some(choice => !String(choice ?? '').trim()) ||
    new Set(choices).size !== choices.length;

  const choiceIds = choices.map((choice, index) =>
    usePositionalChoices ? `option:${index}` : choice
  );

  const correctChoice =
    correctIndex >= 0 && correctIndex < choiceIds.length
      ? choiceIds[correctIndex]
      : null;

  const selectedIndex =
    selectedChoice === null
      ? -1
      : choiceIds.indexOf(selectedChoice);

  const describeChoice = (index: number): string | undefined => {
    if (index < 0 || index >= choices.length) return undefined;
    const letter = String.fromCharCode(65 + index);
    const content = String(choices[index] ?? '').trim();
    return content ? `${letter}: ${content}` : `Alternativa ${letter} (visual)`;
  };
  // CORRECTION_FEEDBACK_V1
  // POST_SESSION_REVIEW_V1
  const canConsultLex = isAnswered || resultReview;
  const isBlankResult = resultReview && !isAnswered;

  const showCorrection =
    canConsultLex &&
    revealCorrection &&
    correctIndex >= 0 &&
    correctIndex < choices.length;

  const isCorrect = Boolean(selectedChoice && correctChoice && selectedChoice === correctChoice);
  // VISUAL_RENDER_SAFETY_V1
  const [visualStatuses, setVisualStatuses] = useState<
    Record<string, VisualLoadStatus>
  >({});

  const handleVisualStatus = useCallback((
    key: string,
    status: VisualLoadStatus
  ) => {
    setVisualStatuses(previous => {
      if (previous[key] === status) return previous;

      return {
        ...previous,
        [key]: status,
      };
    });
  }, []);

  const requiredVisualAssets = question.payload?.visualAssets ?? [];

  const visualMetadataInvalid = requiredVisualAssets.some(asset =>
    !asset.storagePath?.trim() ||
    !['statement', 'support_text', 'option'].includes(asset.placement) ||
    (
      asset.placement === 'option' &&
      (
        !Number.isInteger(asset.optionIndex) ||
        Number(asset.optionIndex) < 0 ||
        Number(asset.optionIndex) >= choices.length
      )
    )
  );

  const visualHasError = visualMetadataInvalid ||
    requiredVisualAssets.some(asset =>
      visualStatuses[getVisualAssetKey(asset)] === 'error'
    );

  const visualReady = !visualHasError &&
    requiredVisualAssets.every(asset =>
      visualStatuses[getVisualAssetKey(asset)] === 'ready'
    );

  const canAnswer = visualReady &&
    (
      hasSavedConfirmedAnswer ||
      Boolean(analysis?.isConfirmed && !analysisLoading)
    );

  const handleSelectChoice = (choice: string) => {
    if (!canAnswer || isAnswered || resultReview) return;
    onSelectChoice(choice);
  };

  const handleConfirmChoice = () => {
    if (selectedIndex < 0 || !selectedChoice || !canAnswer || isAnswered || resultReview) return;
    onConfirmChoice(selectedChoice, selectedChoice === correctChoice);
  };

  const handleSaveNote = () => {
    writeStoredNote(question.id, noteDraft);
    if (onSaveErrorNote) {
      onSaveErrorNote(question, noteDraft);
    }
    setNoteSavedFeedback(true);
    setTimeout(() => setNoteSavedFeedback(false), 2200);
  };

  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');

  const sendTutorPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();

    if (!trimmed || chatLoading || !canConsultLex || !revealCorrection) return;

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    const history = chatMessages
      .filter(msg => !msg.id.startsWith('intro-'))
      .map(msg => ({
        id: msg.id,
        role: msg.role === 'tutor'
          ? 'assistant' as const
          : 'user' as const,
        content: msg.text,
        createdAt: new Date().toISOString(),
      }));

    setChatMessages(prev => [...prev, userTurn]);
    setChatInput('');
    setChatLoading(true);
    setChatError('');

    try {
      const result = await askLexStudium({
        context: {
          mode: 'estudar',
          hasAnsweredCurrentQuestion: canConsultLex,
          subject: question.subject,
          topic: question.topic,
          lawReference: `${question.legislation} - ${question.article}`,
          articleText: usableLex?.lawVerified === true
            ? usableLex.articleText
            : undefined,
          statement: question.prompt,
          options: choices,
          correctAnswer: describeChoice(correctIndex),
          userAnswer: describeChoice(selectedIndex),
          rationale: question.explanation,
          banca: question.banca || question.exam_board || undefined,
        },
        history,
        userMessage: trimmed,
      });

      setChatMessages(prev => [...prev, {
        id: `t-${Date.now()}`,
        role: 'tutor',
        text: result.reply,
      }]);
    } catch {
      setChatError('Não foi possível consultar o Lex Studium. Tente novamente.');
    } finally {
      setChatLoading(false);
    }
  };
  // LEX_ADVANCED_TABS_V1
  const storedLex = question.payload?.lexAnalysis;

  const usableLex =
    storedLex?.status === 'ready' &&
    hasSavedConfirmedAnswer &&
    storedLex.correctLetter === String.fromCharCode(65 + correctIndex)
      ? storedLex
      : undefined;

  const storedTraps = usableLex?.bankTraps ?? [];
  const storedDeadlines = usableLex?.deadlines ?? [];
  const storedExceptions = usableLex?.exceptions ?? [];

  const hasDeadlinesOrExceptions =
    storedDeadlines.length > 0 ||
    storedExceptions.length > 0;

  return (
    <article
      className="rounded-2xl border border-sky-400/25 p-6 sm:p-8 space-y-6 text-white shadow-xl"
      style={{ background: 'linear-gradient(135deg, #061024 0%, #0b1d3d 55%, #122e5e 100%)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-400/20 pb-4">
        <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
          <span className="font-bold text-sky-200">{question.subject}</span>
          <span className="text-sky-300/60">·</span>
          <span className="text-white/90 font-medium">
            {question.legislation} — {question.article}
          </span>
        </div>

      </div>

      {question.question_origin==='ai_generated'&&<p className="text-xs text-sky-300">Gerada no app · LEX STUDIUM {question.reference_board&&'· Estilo '+question.reference_board}</p>}
      {cardTab === 'question' ? (
        <>
          <div className="space-y-2">
            <QuestionVisualContent
              assets={question.payload?.visualAssets}
              placement="support_text"
              onStatusChange={handleVisualStatus}
            />
            {question.payload?.supportText && (
              <p className="whitespace-pre-wrap text-slate-200 leading-relaxed">
                {question.payload.supportText}
              </p>
            )}
            <p className="text-base sm:text-lg font-medium text-white leading-relaxed">
              {question.prompt || question.full_text || (question as any).statement || 'Enunciado não disponível.'}
            </p>
            <QuestionVisualContent
              assets={question.payload?.visualAssets}
              placement="statement"
              onStatusChange={handleVisualStatus}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-xs sm:text-sm text-sky-200/85">{resultReview ? 'Consulta pós-sessão' : 'Escolha uma alternativa'}</p>
            </div>
          </div>

          {!isAnswered && !resultReview && !visualReady && (
            <div
              role={visualHasError ? 'alert' : 'status'}
              className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-sm text-amber-100"
            >
              <p className="font-bold">
                {visualHasError
                  ? 'Conteudo visual indisponivel'
                  : 'Aguardando carregamento das imagens'}
              </p>
              <p className="mt-1">
                {visualHasError
                  ? 'Nao responda sem visualizar todo o conteudo. Tente carregar novamente ou pule a questao.'
                  : 'As alternativas serao liberadas quando todas as imagens estiverem disponiveis.'}
              </p>
            </div>
          )}

          {analysisLoading && <p className="text-sm text-sky-200">Lex Studium esta analisando a questao...</p>}
          {analysisError && <p className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-sm text-amber-100">{analysisError}</p>}
          <div className="space-y-3">
            {choices.map((choice, idx) => {
              const letter = String.fromCharCode(65 + idx);
              const cleanText = String(choice ?? '').trim().replace(/^[A-Ea-e]\s*[\)\.\-:]\s*/, '');
              const picked = selectedChoice === choiceIds[idx];
              const correctOption = showCorrection && idx === correctIndex;
              const wrongOption = showCorrection && picked && idx !== correctIndex;

              return (
                <div key={`${letter}-${idx}`} className="space-y-2">
                  {/* VISUAL_OPTIONS_RENDER_V1 */}
                  <DSButton
                  type="button"
                  disabled={!canAnswer || isAnswered || resultReview}
                  onClick={() => handleSelectChoice(choiceIds[idx])}
                  className={`w-full text-left px-5 py-4 rounded-2xl border text-sm sm:text-base transition-all cursor-pointer flex items-center gap-4 ${
                    correctOption
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                      : wrongOption
                        ? 'border-rose-400 bg-rose-500/20 text-rose-100'
                        : picked
                          ? 'border-sky-400 bg-sky-500/25 text-white shadow-md'
                          : 'border-sky-400/20 bg-[#071329]/80 text-white hover:border-sky-400/45 hover:bg-[#0c2044]/90'
                  }`}
                >
                  <span
                    className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-xs sm:text-sm font-bold border ${
                      correctOption
                        ? 'bg-emerald-600 border-emerald-300 text-white'
                        : wrongOption
                          ? 'bg-rose-600 border-rose-300 text-white'
                          : picked
                            ? 'bg-sky-500 border-sky-200 text-white'
                            : 'bg-[#0b1b38] border-sky-400/30 text-sky-200'
                    }`}
                  >
                    {letter}
                  </span>
                  <span className="leading-relaxed flex-1 min-w-0 break-words whitespace-pre-wrap">{cleanText}</span>
                  {correctOption && (
                    <span className="text-xs font-bold text-emerald-300">
                      {picked ? 'Sua resposta correta' : 'Gabarito'}
                    </span>
                  )}
                  {wrongOption && (
                    <span className="text-xs font-bold text-rose-300">
                      Sua resposta incorreta
                    </span>
                  )}
                </DSButton>
                  <QuestionVisualContent
                    assets={question.payload?.visualAssets}
                    placement="option"
                    optionIndex={idx}
                    onStatusChange={handleVisualStatus}
                  />
                </div>
              );
            })}
          </div>

          {showCorrection && (
            <DS11StatusBox className={`rounded-xl border p-4 space-y-1 ${
              isBlankResult
                ? 'border-sky-400/30 bg-sky-500/10'
                : isCorrect
                ? 'border-emerald-400/40 bg-emerald-500/10'
                : 'border-rose-400/40 bg-rose-500/10'
            }`} role="status">
              <p className={`font-bold ${
                isBlankResult ? 'text-slate-300' : isCorrect ? 'text-emerald-300' : 'text-rose-300'
              }`}>
                {isBlankResult ? 'Questão em branco' : isCorrect ? 'Resposta correta' : 'Resposta incorreta'}
              </p>
              <p className="text-sm text-white">
                Sua resposta: {selectedIndex >= 0
                  ? String.fromCharCode(65 + selectedIndex)
                  : isBlankResult ? 'Em branco' : 'Não identificada'}
              </p>
              <p className="font-semibold text-emerald-300">
                Gabarito: {String.fromCharCode(65 + correctIndex)}
              </p>
            </DS11StatusBox>
          )}

          {isAnswered && !revealCorrection && (
            <p className="text-sm text-sky-200">
              Resposta registrada. Confira o gabarito ao finalizar.
            </p>
          )}

          {canAnswer && !isAnswered && !resultReview && (
            <DSButton
              type="button"
              disabled={!selectedChoice || !canAnswer}
              onClick={handleConfirmChoice}
              className="w-full rounded-xl bg-sky-500 px-5 py-3 font-bold text-white transition-all hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Responder
            </DSButton>
          )}
        </>
      ) : null}

      {/* LEX_COLLAPSIBLE_V1 */}
      {canConsultLex && revealCorrection && (
        <DSButton
          type="button"
          aria-expanded={lexExpanded}
          aria-controls="lex-expanded-content"
          onClick={() => setLexExpanded(value => !value)}
          className="w-full flex items-center justify-between gap-4 rounded-2xl border border-sky-400/30 bg-[#071329] p-4 text-left hover:bg-[#0b1d3d] transition-colors"
        >
          <div className="space-y-1">
            <div className="font-bold text-sky-200">
              LEX STUDIUM
            </div>
            <div className="text-sm text-slate-300">
              Consultar explicações e comentários
            </div>
          </div>
          {/* LEX_COLLAPSIBLE_V2 */}
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`h-6 w-6 shrink-0 text-sky-200 transition-transform duration-200 ${
              lexExpanded ? 'rotate-180' : ''
            }`}
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </DSButton>
      )}

      {/* LEX_UNIFIED_V1 */}
      {canConsultLex && revealCorrection && (
        <section
          id="lex-expanded-content"
          hidden={!lexExpanded}
          className={`lex-studium rounded-2xl border border-sky-400/30 bg-[#071329] p-4 sm:p-6 space-y-5 ${lexExpanded ? '' : '!hidden'}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <SectionTitle className="font-bold text-sky-200">LEX STUDIUM</SectionTitle>
              <p className="text-slate-300">Seu professor de estudos jurídicos</p>
            </div>
            <span className={`font-semibold ${isBlankResult ? 'text-slate-300' : isCorrect ? 'text-emerald-300' : 'text-rose-300'}`}>
              {isBlankResult ? 'Questão em branco' : isCorrect ? 'Resposta correta' : 'Resposta incorreta'}
            </span>
          </div>

          <div className="lex-tabs">
            {([
              ['tutor', 'Tirar dúvidas'],
              ['comment', 'Alternativas comentadas'],
              ['pegadinhas', 'Pegadinhas da banca'],
              ['lei_seca', 'Lei seca'],
              ['prazos', 'Prazos e exceções'],
              ['note', 'Caderno de erros'],
            ] as const).filter(([id]) => id !== 'prazos' || hasDeadlinesOrExceptions).map(([id, label]) => (
              <DSButton
                key={id}
                type="button"
                aria-pressed={activeAuxTab === id}
                onClick={() => setActiveAuxTab(id)} className="ds-control-segment"
              >
                {label}
              </DSButton>
            ))}
          </div>

          {activeAuxTab === 'comment' && (
            <div className="space-y-4">
              {choices.map((choice, idx) => (
                <DS11StatusBox
                  key={idx}
                  className={`rounded-xl border p-4 space-y-3 ${
                    idx === correctIndex
                      ? 'border-emerald-400/40 bg-emerald-950/30'
                      : 'border-rose-400/30 bg-rose-950/15'
                  }`}
                >
                  <div className={`font-bold ${idx === correctIndex ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {String.fromCharCode(65 + idx)} — {idx === correctIndex ? 'Correta' : 'Incorreta'}
                  </div>
                  <p className="lex-reading">{choice}</p>
                  <QuestionVisualContent
                    assets={question.payload?.visualAssets}
                    placement="option"
                    optionIndex={idx}
                  />
                  <p className="lex-reading text-slate-300">
                    {getStoredAlternativeComment(question, idx) ||
                      'Comentário individual ainda não disponível nesta questão.'}
                  </p>
                </DS11StatusBox>
              ))}
            </div>
          )}

          {activeAuxTab === 'pegadinhas' && (
            <div className="space-y-4">
              {storedTraps.length > 0 ? (
                <>
                  <p className="text-sm text-slate-400">
                    Análise da IA sobre esta questão.
                    Referências sujeitas à conferência jurídica.
                  </p>

                  {storedTraps.map((trap, index) => (
                    <div
                      key={index}
                      className="rounded-xl border border-sky-400/30 bg-[#0b1d3d] p-4 space-y-4"
                    >
                      <h3 className="font-bold text-sky-200">
                        Pegadinha {index + 1}
                      </h3>

                      {trap.originalExpression && (
                        <div className="rounded-xl border border-emerald-400/40 bg-emerald-950/30 p-4 space-y-2">
                          <p className="font-bold text-emerald-300">
                            Expressão correta indicada
                          </p>
                          <p className="lex-reading">
                            {trap.originalExpression}
                          </p>
                        </div>
                      )}

                      {trap.alteredExpression && (
                        <div className="rounded-xl border border-rose-400/30 bg-rose-950/15 p-4 space-y-2">
                          <p className="font-bold text-rose-300">
                            Expressão alterada
                          </p>
                          <p className="lex-reading">
                            {trap.alteredExpression}
                          </p>
                        </div>
                      )}

                      <p className="font-bold text-sky-200">
                        Onde está a pegadinha?
                      </p>

                      <p className="lex-reading">
                        {trap.description}
                      </p>

                      {trap.source && (
                        <p className="text-sm text-slate-300">
                          Fonte: {trap.source}
                        </p>
                      )}
                    </div>
                  ))}
                </>
              ) : (
                <p className="lex-reading text-slate-300">
                  {usableLex?.bankTraps !== undefined
                    ? 'Nenhuma pegadinha específica registrada.'
                    : 'Análise de pegadinhas ainda não disponível.'}
                </p>
              )}
            </div>
          )}

          {activeAuxTab === 'prazos' &&
            hasDeadlinesOrExceptions && (
            <div className="space-y-5">

              <p className="text-sm text-slate-400">
                Conteúdo identificado pela IA.
                Confira os dispositivos legais indicados.
              </p>

              {storedDeadlines.length > 0 && (
                <div className="space-y-3">
                  <h3 className="font-bold text-amber-200">
                    Prazos
                  </h3>

                  {storedDeadlines.map((item, index) => (
                    <div
                      key={index}
                      className="rounded-xl border border-amber-400/30 bg-amber-950/20 p-4 space-y-3"
                    >
                      <p className="lex-reading">
                        {item.description}
                      </p>

                      <p className="text-sm font-semibold text-amber-200">
                        {item.legalReference}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {storedExceptions.length > 0 && (
                <div className="space-y-3">
                  <h3 className="font-bold text-sky-200">
                    Exceções
                  </h3>

                  {storedExceptions.map((item, index) => (
                    <div
                      key={index}
                      className="rounded-xl border border-sky-400/30 bg-[#0b1d3d] p-4 space-y-3"
                    >
                      <p className="lex-reading">
                        {item.description}
                      </p>

                      <p className="text-sm font-semibold text-sky-200">
                        {item.legalReference}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeAuxTab === 'lei_seca' && (
            <div className="lex-reading">
              {usableLex?.lawVerified === true
                ? usableLex.articleText || 'Texto legal indisponível.'
                : 'Texto legal verificado ainda não cadastrado.'}
            </div>
          )}
          {canConsultLex && activeAuxTab === 'tutor' && (
        <div
          className="min-h-[130px] rounded-2xl border border-sky-400/30 p-5 sm:p-6 flex flex-col justify-between gap-4 shadow-inner"
          style={{ background: 'linear-gradient(145deg, #050d1d 0%, #091b3b 60%, #0e2954 100%)' }}
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-400/20 pb-3">
              <div>
                <span className="text-sm font-bold text-white">Lex Professor · Chat da Questão</span>
                <p className="text-xs text-sky-200/80">
                  {question.legislation} — {question.article}
                </p>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-sky-500/20 border border-sky-400/35 text-sky-200 font-semibold">
                Comandos rápidos ativos
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {LEX_COMMANDS.map((cmd) => (
                <DSButton
                  key={cmd}
                  type="button"
                  disabled={chatLoading} onClick={() => sendTutorPrompt(cmd)}
                  className="px-3 py-1.5 rounded-lg text-[11px] font-bold tracking-wide bg-[#0b1d3d] hover:bg-sky-500/30 text-sky-100 border border-sky-400/30 transition-colors cursor-pointer"
                >
                  {cmd}
                </DSButton>
              ))}
            </div>

            <div className="min-h-[130px] lex-messages min-h-[180px] space-y-4">
              {chatLoading && <p className="text-sky-200">Lex Studium está elaborando a resposta...</p>}
              {chatError && <p role="alert" className="text-rose-300">{chatError}</p>}
              {chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-full rounded-2xl px-4 py-3 text-lg leading-relaxed whitespace-pre-wrap break-words ${
                      msg.role === 'user'
                        ? 'bg-sky-500 text-white font-medium shadow'
                        : (msg.id.startsWith('intro-') ? 'bg-transparent border-0 text-white' : 'bg-[#0c2044]/95 border border-sky-400/25 text-white')
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col items-stretch gap-3 pt-2 border-t border-sky-400/20">
            <DSTextarea rows={4}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  sendTutorPrompt(chatInput);
                }
              }}
              placeholder="Pergunte ao Lex Professor ou digite um comando (ex.: LEX, MODO LÚDICO)..."
              className="flex-1 rounded-xl bg-[#040b18] border-2 border-sky-400/70 px-4 text-xs sm:text-sm text-white placeholder:text-sky-200/50 focus:outline-none focus:border-sky-300 h-36 min-h-[140px] py-3"
            />
            <DSButton
              type="button"
              disabled={chatLoading || !chatInput.trim()} onClick={() => sendTutorPrompt(chatInput)}
              className="px-5 py-3 rounded-xl text-xs sm:text-sm font-semibold bg-sky-500 hover:bg-sky-400 text-white transition-colors cursor-pointer"
            >
              Enviar
            </DSButton>
          </div>
        </div>
      )}

          {canConsultLex && activeAuxTab === 'note' && (
        <div
          className="min-h-[130px] rounded-2xl border border-amber-400/35 p-5 sm:p-6 flex flex-col justify-between gap-4"
          style={{ background: 'linear-gradient(145deg, #061024 0%, #0d1f3e 100%)' }}
        >
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-bold text-amber-300">
                Caderno de Erros — Anotação Detalhada da Questão
              </label>
              <span className="text-xs text-sky-200/75">{question.article}</span>
            </div>
            <DSTextarea
              rows={5}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="Escreva aqui o motivo do erro, pegadinha da banca, prazo ou regra que você quer fixar..."
              className="w-full rounded-xl bg-[#040a17] border border-amber-400/35 px-4 py-3 text-xs sm:text-sm text-white placeholder:text-sky-200/50 focus:outline-none focus:border-amber-400 leading-relaxed"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-sky-100/85">
              {noteSavedFeedback
                ? 'Anotação salva no Caderno de Erros!'
                : 'Salva por questão no navegador e disponível para revisão.'}
            </span>
            <DSButton
              type="button"
              onClick={handleSaveNote}
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-amber-500/25 text-amber-200 border border-amber-400/45 hover:bg-amber-500/35 cursor-pointer"
            >
              Salvar anotação
            </DSButton>
          </div>
        </div>
      )}
        </section>
      )}
    </article>
  );
}
