import { MetricValue as DS11MetricValue, StatusBox as DS11StatusBox, StatusIndicator as DS11StatusIndicator } from "../../components/ui/designSystem";
import { SectionBox as DS9SectionBox, Panel as DS9Panel } from "../../components/ui/designSystem";
import { Button as DSButton, Input as DSInput, Select as DSSelect, Textarea as DSTextarea } from "../../components/ui/designSystem";
import { SectionTitle } from '../../components/ui/designSystem';
import { uiConfirm } from '../../components/ui/dialogs';
import { AdminManagementPanel } from './AdminManagementPanel';
// LAW_IMPORT_PERFORMANCE_V1
// LAW_IMPORT_SOURCE_FIX_V4
// LAW_IMPORT_EARLY_DRAFT_V3
// LAW_IMPORT_INTEGRATION_V2
// LAW_IMPORT_STATE_ISOLATION_V2
import {
  saveIsolatedLawImportDraft,
  loadIsolatedLawImportDraft,
  discardIsolatedLawImportDraft,
  type LawImportDraft
} from '../../services/lawImportDraftService';
import { sortLawArticles } from '../../services/lawOrderingService';

// LAW_PREVIEW_ORDER_V2

import { isRevokedLawArticle } from '../../services/lawDeviceService';
import { detectLawIdentity, buildLawIntegrityReport } from '../../services/lawIntegrityService';
import { ApiUsagePanel } from './ApiUsagePanel';
import { QuestionPdfViewer } from './QuestionPdfViewer';
import { uploadQuestionAsset, getQuestionAssetUrl } from '../../services/questionAssetsService';
import type { PdfVisualCrop } from '../../services/questionVisualExtractionService';
import type { QuestionVisualAsset } from '../../types';

// ADMIN_FINISH_V1
import { LegalLinksPanel } from './LegalLinksPanel';
import { LawLibraryPanel } from './LawLibraryPanel';
import { LawPreferencesPanel } from './LawPreferencesPanel';
import {
  loadLawPreferences,
  applyLawPreferences,
  type LawPreference,
} from '../../services/lawPreferencesService';
import { linkQuestionLegalContent } from '../../utils/legalLinking';
import type { QuestionPayload } from '../../types';
import type { LexStoredAnalysis, LegalQuestionClassification } from '../../types';
import { analyzeQuestionWithLex } from '../../services/lexStudiumService';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  loadBatchDraft,
  saveBatchDraft,
  deleteBatchDraft,
  type BatchDraft,
} from '../../services/batchDraftService';
import { analyzeLawText, type DetectedLawArticle } from '../../services/lawAiService';
import { extractLawPdfText } from '../../services/lawPdfImportService';
import { uploadLawPdf, deleteLawPdf } from '../../services/lawPdfService';
import {
  hasGeminiQuestionParserKey,
  parseQuestionWithGeminiApi,
} from '../../services/questionParserApiService';
import { detectArticleAndSubtheme } from '../../utils/questionAiDetector';
import { isExactDuplicateQuestion, normalizeOptions } from '../../utils/questionSafe';
import { supabase } from '../../services/supabaseClient';
import { detectQuestionMetadata } from '../../services/questionMetadataDetector';
import {
  extractQuestionFileText,
  splitAndParseQuestionsBatch,
  type ParsedBatchQuestion,
  confirmMetadataExternal,
} from '../../services/questionBatchImportService';
import {
  saveLawArticlesToSupabase,
  saveSubjectToSupabase,
  splitLawTextIntoArticles,
} from '../../services/screenActionsService';
import type { LawArticleItem, Question, QuestionReport, SubjectItem } from '../../types';

import type {GeneratedDraft} from '../../components/LexGeneratedPanel';
import { proposeLexAction, confirmAndExecuteLexAction } from '../../services/lexActionService';
interface AdminPageProps {
  generatedDrafts?:GeneratedDraft[];
  onGeneratedLoaded?:()=>void;
  isAdmin: boolean;
  questions: Question[];
  subjects?: SubjectItem[];
  lawArticles: LawArticleItem[];
  reports: QuestionReport[];
  onQuestionCreated?: (question: Question) => void;
  onSubjectCreated?: (subject: SubjectItem) => void;
  onArticlesCreated?: (articles: LawArticleItem[]) => void;
}

function formatOptionsForTextarea(options: string[]): string {
  const letters = ['A', 'B', 'C', 'D', 'E'];
  if (!options || options.length === 0) {
    return '(A) \n(B) \n(C) \n(D) \n(E) ';
  }
  return options
    .map((opt, idx) => {
      const cleaned = opt.replace(/^\s*(?:\([a-eA-E]\)|[a-eA-E][).\-:])\s*/, '').trim();
      const letter = letters[idx] ?? String.fromCharCode(65 + idx);
      return `(${letter}) ${cleaned}`;
    })
    .join('\n');
}

function parseOptionsFromTextarea(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.replace(/^\s*(?:\([a-eA-E]\)|[a-eA-E][).\-:])\s*/, '').trim())
    .filter(Boolean);
}

/* VISUAL_INTEGRITY_V2 */
function parseVisualOptions(text: string, originalCount: number): string[] {
  const result = Array.from({ length: originalCount }, () => '');
  const seen = new Set<number>();
  let current = -1;

  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:\(([A-E])\)|([A-E])[).:\-])\s*(.*)$/i);

    if (match) {
      current = (match[1] || match[2]).toUpperCase().charCodeAt(0) - 65;

      if (current >= originalCount || seen.has(current)) {
        return [];
      }

      seen.add(current);
      result[current] = match[3].trim();
    } else if (current >= 0 && line.trim()) {
      result[current] = [result[current], line.trim()].filter(Boolean).join('\n');
    } else if (line.trim()) {
      return [];
    }
  }

  return seen.size === originalCount ? result : [];
}
function resolveCorrectIndex(answer: string, optionsCount: number): number {
  const trimmed = answer.trim().toUpperCase();
  if (!trimmed) return -1;

  const letterMatch = trimmed.match(/^\(?([A-E])\)?$/);
  if (letterMatch) {
    const idx = letterMatch[1].charCodeAt(0) - 65;
    return idx >= 0 && idx < optionsCount ? idx : -1;
  }

  const num = Number(trimmed);
  if (!Number.isNaN(num) && num >= 1 && num <= optionsCount) {
    return num - 1;
  }

  return -1;
}

function extractBancaAndYear(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  const bancaMatch = cleaned.match(
    /\b(VUNESP|FCC|CESPE|CEBRASPE|FGV|IBFC|QUADRIX|CONSULPLAN|AOCP|FUNDATEC|OBJETIVA|IADES|CESGRANRIO|ESAF|COMPERVE|COPERVE|FADESP|IDECAN|INSTITUTO\s+AO\s+CP)\b/i
  );
  const yearMatch = cleaned.match(/\b(20\d{2}|199\d)\b/);
  const banca = bancaMatch ? bancaMatch[1].toUpperCase() : '';
  const year = yearMatch ? yearMatch[1] : '';
  if (banca && year) return `${banca} - ${year}`;
  return banca || year || '';
}

function inferArticleFromContext(
  text: string,
  subjectName: string,
  lawArticles: LawArticleItem[]
): string {
  const directMatch = text.match(
    /\b(?:art\.?|artigo)\s*\d+[º°a-zA-Z]*(?:\s*,?\s*(?:§+\s*\d*[º°]?|inciso\s+[IVXLCDM]+|par[aá]grafo\s+\w+))?/i
  );
  if (directMatch) {
    return directMatch[0].replace(/\s+/g, ' ').trim();
  }

  const normalizedSubject = subjectName.toLowerCase();
  const subjectLaws = lawArticles.filter((law) => {
    if (law.is_revoked === true) return false;
    const mat = (law.materia || '').toLowerCase();
    const tit = (law.titulo_lei || '').toLowerCase();
    if (normalizedSubject.includes('penal')) {
      return mat.includes('penal') || tit.includes('penal') || tit.includes('código penal');
    }
    return normalizedSubject && (mat.includes(normalizedSubject) || tit.includes(normalizedSubject));
  });

  const lowerText = text.toLowerCase();
  let bestArticle = '';
  let bestScore = 0;

  for (const law of subjectLaws) {
    const source = `${law.tema || ''} ${law.subtema || ''} ${law.texto_artigo || ''}`.toLowerCase();
    const words = lowerText
      .replace(/[^a-zà-ú0-9\s]/gi, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 5);

    let score = 0;
    for (const w of words) {
      if (source.includes(w)) {
        score += 1;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestArticle = law.numero_artigo || '';
    }
  }

  if (bestArticle) {
    return bestArticle;
  }

  if (normalizedSubject.includes('penal')) {
    if (lowerText.includes('peculato')) return 'Art. 312 (CP)';
    if (lowerText.includes('concussão')) return 'Art. 316 (CP)';
    if (lowerText.includes('corrupção passiva')) return 'Art. 317 (CP)';
    if (lowerText.includes('corrupção ativa')) return 'Art. 333 (CP)';
    if (lowerText.includes('prevaricação')) return 'Art. 319 (CP)';
    if (lowerText.includes('furto')) return 'Art. 155 (CP)';
    if (lowerText.includes('roubo')) return 'Art. 157 (CP)';
    if (lowerText.includes('estelionato')) return 'Art. 171 (CP)';
    if (lowerText.includes('falsidade ideológica')) return 'Art. 299 (CP)';
    if (lowerText.includes('homicídio')) return 'Art. 121 (CP)';
    if (lowerText.includes('lesão corporal')) return 'Art. 129 (CP)';
  }

  return '';
}

function formatArticlesAndThemes(article: string, theme: string): string {
  const cleanArt = (article || '').trim();
  const cleanTheme = (theme || '').trim();
  if (cleanArt && cleanTheme && !cleanArt.toLowerCase().includes(cleanTheme.toLowerCase())) {
    return `${cleanArt} — ${cleanTheme}`;
  }
  return cleanArt || cleanTheme || '';
}

function splitArticlesAndThemes(combined: string): { article: string; theme: string } {
  const trimmed = (combined || '').trim();
  if (!trimmed) return { article: '', theme: '' };
  const sepMatch = trimmed.match(/^(.+?)(?:\s+[—–\-|•]+\s+)(.+)$/);
  if (sepMatch) {
    return {
      article: sepMatch[1].trim(),
      theme: sepMatch[2].trim(),
    };
  }
  if (/^(?:art\.?|artigo)\s*\d+/i.test(trimmed)) {
    return { article: trimmed, theme: '' };
  }
  return { article: '', theme: trimmed };
}

function buildAlternativeComments(
  options: string[],
  correctIndex: number,
  articleAndTheme: string,
  bancaAndYear: string,
  existingExplanation: string
): string {
  if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
    return existingExplanation.trim();
  }

  if (!options || options.length === 0) {
    return existingExplanation.trim();
  }
  const letters = ['A', 'B', 'C', 'D', 'E'];
  const refParts = [articleAndTheme.trim(), bancaAndYear.trim()].filter(Boolean);
  const ref = refParts.join(' • ');
  const lines = options.map((opt, idx) => {
    const letter = letters[idx] ?? String.fromCharCode(65 + idx);
    if (idx === correctIndex) {
      return `Alternativa (${letter}) — CORRETA${ref ? ` (${ref})` : ''}: "${opt}" — Atende ao dispositivo e ao tema analisado.`;
    }
    return `Alternativa (${letter}) — INCORRETA: "${opt}" — Diverge do gabarito (${letters[correctIndex] ?? 'A'}) ou apresenta restrição/extensão indevida${
      ref ? ` em relação a ${ref}` : ''
    }.`;
  });

  if (existingExplanation.trim()) {
    lines.push(`Fundamentação / Observação: ${existingExplanation.trim()}`);
  }
  return lines.join('\n');
}

function parseRawQuestionBlock(rawText: string) {
  const cleaned = rawText.replace(/\r\n/g, '\n').trim();
  const bancaAndYear = extractBancaAndYear(cleaned);

  const gabaritoMatch = cleaned.match(
    /(?:gabarito|resposta|alternativa\s+correta)\s*[:\-]?\s*\(?([A-E])\)?/i
  );
  const detectedGabarito = gabaritoMatch ? gabaritoMatch[1].toUpperCase() : '';

  const comentarioMatch = cleaned.match(
    /(?:coment[aá]rio(?:s)?|explica[cç][aã]o|justificativa|fundamenta[cç][aã]o)\s*[:\-]\s*([\s\S]+)$/i
  );
  const detectedComentario = comentarioMatch ? comentarioMatch[1].trim() : '';

  const bodyWithoutTail = cleaned
    .replace(
      /(?:gabarito|resposta|alternativa\s+correta)\s*[:\-]?\s*\(?[A-E]\)?[\s\S]*$/i,
      ''
    )
    .replace(
      /(?:coment[aá]rio(?:s)?|explica[cç][aã]o|justificativa|fundamenta[cç][aã]o)\s*[:\-][\s\S]*$/i,
      ''
    )
    .trim();

  const optionStartRegex =
    /(?:^|\n|\s{2,}|\s+(?=\([A-E]\)|[A-E][).\-]))\s*(?:\(([A-E])\)|([A-E])[).\-])\s+/gi;

  const matches: { letter: string; fullMatchStart: number; contentStart: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = optionStartRegex.exec(bodyWithoutTail)) !== null) {
    const letter = (m[1] || m[2]).toUpperCase();
    const prevLetter = matches.length > 0 ? matches[matches.length - 1].letter : '';
    if (matches.length === 0 && letter !== 'A') {
      continue;
    }
    if (prevLetter && letter.charCodeAt(0) <= prevLetter.charCodeAt(0)) {
      continue;
    }
    matches.push({
      letter,
      fullMatchStart: m.index,
      contentStart: m.index + m[0].length,
    });
  }

  let extractedStatement = bodyWithoutTail;
  const extractedOptions: string[] = [];

  if (matches.length >= 2) {
    extractedStatement = bodyWithoutTail.slice(0, matches[0].fullMatchStart).trim();
    for (let i = 0; i < matches.length; i++) {
      const start = matches[i].contentStart;
      const end = i + 1 < matches.length ? matches[i + 1].fullMatchStart : bodyWithoutTail.length;
      const optText = bodyWithoutTail.slice(start, end).replace(/\s+/g, ' ').trim();
      if (optText) {
        extractedOptions.push(optText);
      }
    }
  }

  const resolvedLetter = detectedGabarito;
  const correctIdx = resolvedLetter
    ? resolveCorrectIndex(resolvedLetter, extractedOptions.length)
    : -1;

  return {
    statement: extractedStatement,
    options: extractedOptions,
    correctLetter: resolvedLetter,
    correctIndex: correctIdx,
    explanation: detectedComentario,
    bancaAndYear,
  };
}

export function AdminPage({
  generatedDrafts=[],onGeneratedLoaded,
  questions,
  subjects = [],
  lawArticles,
  reports,
  onQuestionCreated,
  onSubjectCreated,
  onArticlesCreated,
  isAdmin,
}: AdminPageProps) {

  // LAW_PREFERENCES_ADMIN_V1
  const [lawPreferencesUserId, setLawPreferencesUserId] = useState('');
  const [lawPreferences, setLawPreferences] = useState<LawPreference[]>([]);
  const [lawPreferencesLoading, setLawPreferencesLoading] = useState(true);
  const [lawPreferencesError, setLawPreferencesError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function initializePreferences() {
      try {
        const { data, error } = await supabase.auth.getUser();

        if (error || !data.user) {
          throw new Error('Usuário não identificado.');
        }

        const loaded = await loadLawPreferences(data.user.id);

        if (!cancelled) {
          setLawPreferencesUserId(data.user.id);
          setLawPreferences(loaded);
        }

      } catch (error) {
        if (!cancelled) {
          setLawPreferencesError(
            error instanceof Error
              ? error.message
              : 'Falha ao carregar versões legislativas.'
          );
        }
      } finally {
        if (!cancelled) {
          setLawPreferencesLoading(false);
        }
      }
    }

    void initializePreferences();

    return () => {
      cancelled = true;
    };
  }, []);

  const [tab, setTab] = useState<'questions' | 'subjects' | 'new_question' | 'laws' | 'reports' | 'apis' | 'management'>('new_question');
  const [questionEntryTab, setQuestionEntryTab] =
    useState<'manual' | 'batch'>('manual');

  // VISUAL_CONFERENCE_V1
  const [batchSourcePdf, setBatchSourcePdf] = useState<Blob | null>(null);
  // VISUAL_CONFERENCE_SYNC_V1
  const [visualOnlyPending, setVisualOnlyPending] = useState(true);
  const [visualUrls, setVisualUrls] = useState<Record<string, string>>({});

  const [visualTarget, setVisualTarget] = useState('statement');
  const [visualUploading, setVisualUploading] = useState(false);
  const visualUploadLock = useRef(false);
  const [visualFeedback, setVisualFeedback] = useState('');

  const [batchQueue, setBatchQueue] = useState<ParsedBatchQuestion[]>([]);
  const [batchIndex, setBatchIndex] = useState<number>(0);
  const [batchFileName, setBatchFileName] = useState<string>('');
  const [importingBatch, setImportingBatch] = useState<boolean>(false);
  const [savingBatch, setSavingBatch] = useState<boolean>(false);

  // BATCH_DRAFT_INTEGRATION_V1
  const [draftUserId, setDraftUserId] = useState('');
  const [draftLoading, setDraftLoading] = useState(true);
  const [recoveredDraft, setRecoveredDraft] = useState<BatchDraft | null>(null);
  const [draftError, setDraftError] = useState('');
  const [draftSavedAt, setDraftSavedAt] = useState('');
  const [draftSaving, setDraftSaving] = useState(false);

  const draftOperations = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let cancelled = false;

    async function initializeDraft() {
      try {
        const { data, error } = await supabase.auth.getUser();

        if (error || !data.user) {
          throw new Error('Conta não identificada.');
        }

        const userId = data.user.id;
        const stored = await loadBatchDraft(userId);

        if (!cancelled) {
          setDraftUserId(userId);
          setRecoveredDraft(stored);
          setDraftSavedAt(stored?.updatedAt ?? '');
        }
      } catch (error) {
        if (!cancelled) {
          setDraftError(
            error instanceof Error
              ? error.message
              : 'Falha ao recuperar rascunho.'
          );
        }
      } finally {
        if (!cancelled) {
          setDraftLoading(false);
        }
      }
    }

    if (isAdmin) {
      void initializeDraft();
    } else {
      setDraftLoading(false);
    }

    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  // BATCH_RESULT_PANEL_V1
  const [batchResult, setBatchResult] = useState<{
    processed: number;
    created: number;
    duplicates: number;
    failed: number;
    messages: string[];
  } | null>(null);
  const [createdBatchQuestions, setCreatedBatchQuestions] = useState<Question[]>([]);
  const [deletedQuestionIds, setDeletedQuestionIds] = useState<string[]>([]);
  const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(null);
  const [deletingQuestionId, setDeletingQuestionId] = useState<string | null>(null);
  const [deletingAllQuestions, setDeletingAllQuestions] = useState<boolean>(false);

      // LAW_FILE_CENTER_V1
    const [lawCenterTab, setLawCenterTab] = useState<
      'library' | 'import' | 'versions' | 'links'
    >('library');

    const [lawsSubTab, setLawsSubTab] = useState<'pdf' | 'text'>('pdf');
  const [lawDetectedArticlesPdf, setLawDetectedArticlesPdf] = useState<string>('');
  const [lawDetectedArticlesText, setLawDetectedArticlesText] = useState<string>('');
  const lawDetectedArticles = lawsSubTab === 'pdf'
    ? lawDetectedArticlesPdf : lawDetectedArticlesText;
  const setLawDetectedArticles = lawsSubTab === 'pdf'
    ? setLawDetectedArticlesPdf : setLawDetectedArticlesText;

  const [articlesAndThemes, setArticlesAndThemes] = useState<string>('');
  const [bancaAndYear, setBancaAndYear] = useState<string>('');
  const [localSubjects, setLocalSubjects] = useState<SubjectItem[]>(subjects);
  const [deletedSubjectIds, setDeletedSubjectIds] = useState<string[]>([]);
  const [newSubjectName, setNewSubjectName] = useState<string>('');
  const [savingSubject, setSavingSubject] = useState<boolean>(false);
  const [deletingSubjectId, setDeletingSubjectId] = useState<string | null>(null);

  const [deletedLawIds, setDeletedLawIds] = useState<string[]>([]);
  const [deletingAllLaws, setDeletingAllLaws] = useState<boolean>(false);
  const [lawMateriaPdfState, setLawMateriaPdfState] = useState<string>('');
  const [lawMateriaTextState, setLawMateriaTextState] = useState<string>('');
  const lawMateria = lawsSubTab === 'pdf' ? lawMateriaPdfState : lawMateriaTextState;
  const setLawMateria = lawsSubTab === 'pdf' ? setLawMateriaPdfState : setLawMateriaTextState;
  const [lawTitlePdfState, setLawTitlePdfState] = useState<string>('');
  const [lawTitleTextState, setLawTitleTextState] = useState<string>('');
  const lawTitle = lawsSubTab === 'pdf' ? lawTitlePdfState : lawTitleTextState;
  const setLawTitle = lawsSubTab === 'pdf' ? setLawTitlePdfState : setLawTitleTextState;
  const [lawRawTextPdfState, setLawRawTextPdfState] = useState<string>('');
  const [lawRawTextTextState, setLawRawTextTextState] = useState<string>('');
  const lawRawText = lawsSubTab === 'pdf' ? lawRawTextPdfState : lawRawTextTextState;
  
  const [lawPdfFile, setLawPdfFile] = useState<File | null>(null);
  const [lawPdfPreview, setLawPdfPreview] = useState<DetectedLawArticle[]>([]);
  const [analyzingLawPdf, setAnalyzingLawPdf] = useState(false);
  const [savingLawPdf, setSavingLawPdf] = useState(false);
  const [lawPdfProgress, setLawPdfProgress] = useState('');
  const [savingLaws, setSavingLaws] = useState<boolean>(false);
  const [lawFeedback, setLawFeedback] = useState<string>('');

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(subjects[0]?.id ?? '');
  const [fullManualQuestionText, setFullManualQuestionText] = useState<string>('');
  const [statement, setStatement] = useState<string>('');
  const [optionsText, setOptionsText] = useState<string>('(A) \n(B) \n(C) \n(D) \n(E) ');
  const [correctAnswer, setCorrectAnswer] = useState<string>('');
  const [explanation, setExplanation] = useState<string>('');
  const [separatingQuestion, setSeparatingQuestion] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [editingPendingQuestionId, setEditingPendingQuestionId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string>('');
  const [pendingReviewQuestion, setPendingReviewQuestion] = useState<Question | null>(null);
  const [pendingReviewAnswer, setPendingReviewAnswer] = useState<string>('');
  const [pendingReviewSaving, setPendingReviewSaving] = useState<boolean>(false);
  const [pendingReviewFeedback, setPendingReviewFeedback] = useState<string>('');

  useEffect(() => {
    setLocalSubjects((prev) => {
      const map = new Map<string, SubjectItem>();
      for (const s of prev) {
        if (!deletedSubjectIds.includes(String(s.id))) {
          map.set(String(s.id), s);
        }
      }
      for (const s of subjects) {
        if (!deletedSubjectIds.includes(String(s.id))) {
          map.set(String(s.id), s);
        }
      }
      return Array.from(map.values());
    });
  }, [subjects, deletedSubjectIds]);

  const availableSubjects = useMemo(
    () => localSubjects.filter((s) => !deletedSubjectIds.includes(String(s.id))),
    [localSubjects, deletedSubjectIds]
  );

  const visibleExistingLaws = useMemo(
    () =>
      lawArticles.filter((law, idx) => {
        const key = String(law.id || `law-${idx}`);
        return !deletedLawIds.includes(key);
      }),
    [lawArticles, deletedLawIds]
  );

  const detected = useMemo(
    () =>
      detectQuestionMetadata({
        statement: `${fullManualQuestionText}\n${statement}`,
        explanation,
        subjects: availableSubjects,
      }),
    [fullManualQuestionText, statement, explanation, availableSubjects]
  );

  const resolveSubjectAndArticleAndTheme = (
    contextText: string,
    explicitSubjectId?: string,
    hintArticle?: string,
    hintTheme?: string
  ) => {
    const metaDet = detectQuestionMetadata({
      statement: contextText,
      explanation: `${hintArticle || ''} ${hintTheme || ''}`,
      subjects: availableSubjects,
    });

    const selectedById = explicitSubjectId
      ? availableSubjects.find((s) => s.id === explicitSubjectId)
      : undefined;
    const matchedByAi = metaDet.subject
      ? availableSubjects.find((s) => s.name.toLowerCase() === metaDet.subject?.toLowerCase())
      : undefined;

    const resolvedSubject = matchedByAi || selectedById || availableSubjects[0];
    const resolvedSubjectId = resolvedSubject?.id || '';
    const resolvedSubjectName = resolvedSubject?.name || metaDet.subject || 'Geral';

    const aiMeta = detectArticleAndSubtheme(contextText, resolvedSubjectName);
    const resolvedArt =
      (hintArticle || '').trim() ||
      aiMeta.article ||
      inferArticleFromContext(contextText, resolvedSubjectName, visibleExistingLaws) ||
      'Não identificado';

    const rawTheme = (hintTheme || '').trim() || (aiMeta.subtheme || '').trim();
    const resolvedTheme = rawTheme.toLowerCase() === 'tema geral' ? '' : rawTheme;

    return {
      subjectId: resolvedSubjectId,
      subjectName: resolvedSubjectName,
      article: resolvedArt,
      theme: resolvedTheme,
      combined: formatArticlesAndThemes(resolvedArt, resolvedTheme),
    };
  };

  useEffect(() => {
    if (batchQueue.length > 0) return;

    const combinedSource = `${fullManualQuestionText}\n${statement}\n${optionsText}`.trim();
    if (!combinedSource || combinedSource.length < 8) return;

    const resolved = resolveSubjectAndArticleAndTheme(combinedSource, selectedSubjectId);
    if (resolved.subjectId && resolved.subjectId !== selectedSubjectId) {
      setSelectedSubjectId(resolved.subjectId);
    }
    if (resolved.combined && !articlesAndThemes.trim()) {
      setArticlesAndThemes(resolved.combined);
    }
    const detectedBancaYear = extractBancaAndYear(combinedSource);
    if (detectedBancaYear && !bancaAndYear.trim()) {
      setBancaAndYear(detectedBancaYear);
    }
  }, [fullManualQuestionText, statement, optionsText]);

  const allDisplayedQuestions = useMemo(() => {
    const merged = [...createdBatchQuestions, ...questions];
    const seen = new Set<string>();
    return merged.filter((q, idx) => {
      const key = String(q.id || `idx-${idx}`);
      if (deletedQuestionIds.includes(key)) return false;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [createdBatchQuestions, questions, deletedQuestionIds]);

  const isQuestionReadyForResolution = (q: Question) => {
    const options = q.type === 'true_false' ? ['Verdadeiro', 'Falso'] : (q.payload?.options ?? []);
    const index = q.payload?.correctIndex;
    return q.payload?.answerConfirmed === true &&
      Number.isInteger(index) &&
      Number(index) >= 0 &&
      Number(index) < options.length;
  };

  const confirmedDisplayedQuestions = allDisplayedQuestions.filter(isQuestionReadyForResolution);
  const pendingDisplayedQuestions = allDisplayedQuestions.filter((q) => !isQuestionReadyForResolution(q));

  const handleSeparateManualQuestionWithAi = async () => {
    if (batchQueue[batchIndex]?.visualReviewRequired) {
      setFeedback('Conferencia visual obrigatoria antes da analise por IA.');
      return;
    }
    const sourceText = fullManualQuestionText.trim() || statement.trim();
    if (!sourceText) {
      setFeedback('Cole a questão completa para separar enunciado e alternativas.');
      return;
    }

    setSeparatingQuestion(true);
    try {
      if (hasGeminiQuestionParserKey()) {
        try {
          setFeedback('Separando questão com a Gemini API...');
          const aiParsed = await parseQuestionWithGeminiApi({
            rawText: sourceText,
            availableSubjects: availableSubjects.map((s) => s.name),
            existingGabaritoHint: correctAnswer,
          });

          const matchedSubject = availableSubjects.find(
            (s) => s.name.toLowerCase() === aiParsed.subject.toLowerCase()
          );
          if (matchedSubject) {
            setSelectedSubjectId(matchedSubject.id);
          }

          setStatement(aiParsed.statement || sourceText);
          setOptionsText(formatOptionsForTextarea(aiParsed.options));
          setCorrectAnswer(
            aiParsed.correctLetter ||
              (aiParsed.correctIndex >= 0 ? String.fromCharCode(65 + aiParsed.correctIndex) : '')
          );
          setBancaAndYear(aiParsed.bancaAndYear);
          setArticlesAndThemes(aiParsed.articleAndTheme);
          setExplanation(aiParsed.explanation);
          setFeedback('Questão separada com sucesso via Gemini API.');
          return;
        } catch {
          // Fallback para separação local caso a API não responda ou falhe
        }
      }

      const parsed = parseRawQuestionBlock(sourceText);
      const currentSplit = splitArticlesAndThemes(articlesAndThemes) as { article?: string; theme?: string }; void currentSplit;
      const resolved = resolveSubjectAndArticleAndTheme(
        sourceText,
        selectedSubjectId,
        (currentSplit as any)?.article ?? '',
        (currentSplit as any)?.theme ?? ''
      );

      if (resolved.subjectId) {
        setSelectedSubjectId(resolved.subjectId);
      }

      const resolvedBancaYear = parsed.bancaAndYear || bancaAndYear || extractBancaAndYear(sourceText);
      const nextStatement = parsed.statement || sourceText;
      const nextOptions = parsed.options.length > 0 ? parsed.options : parseOptionsFromTextarea(optionsText);
      const nextIdx = parsed.correctIndex;
      const nextComments = buildAlternativeComments(
        nextOptions,
        nextIdx,
        resolved.combined,
        resolvedBancaYear,
        parsed.explanation || explanation
      );

      setStatement(nextStatement);
      setOptionsText(formatOptionsForTextarea(nextOptions));
      setCorrectAnswer(parsed.correctLetter || (nextIdx >= 0 ? String.fromCharCode(65 + nextIdx) : ''));
      setArticlesAndThemes(resolved.combined);
      setBancaAndYear(resolvedBancaYear);
      setExplanation(nextComments);
      setFeedback(
        `Separado: enunciado, ${nextOptions.length} alternativa(s), matéria (${resolved.subjectName}), ${resolved.combined}${
          resolvedBancaYear ? ` • ${resolvedBancaYear}` : ''
        }.`
      );
    } finally {
      setSeparatingQuestion(false);
    }
  };

  const handleDeleteSingleQuestion = async (q: Question, fallbackKey: string) => {
    if (!await uiConfirm('Deseja realmente excluir esta questão?')) return;
    const key = String(q.id || fallbackKey);
    setDeletingQuestionId(key);
    setFeedback('');
    try {
      if (q.id && !String(q.id).startsWith('local-')) {
        const { error } = await supabase.from('questions').delete().eq('id', q.id);
        if (error) {
          setFeedback(`Erro ao excluir questão: ${error.message}`);
          return;
        }
      }
      setDeletedQuestionIds((prev) => [...prev, key]);
      setCreatedBatchQuestions((prev) => prev.filter((item) => String(item.id) !== key));
      if (expandedQuestionId === key) {
        setExpandedQuestionId(null);
      }
      setFeedback('Questão excluída.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao excluir questão.');
    } finally {
      setDeletingQuestionId(null);
    }
  };

  const handleDeleteAllQuestions = async () => {
    if (allDisplayedQuestions.length === 0) return;

    if (!await uiConfirm(
      `Excluir todas as ${allDisplayedQuestions.length} questões carregadas, incluindo as pendentes?`
    )) return;

    setDeletingAllQuestions(true);
    setFeedback('');
    try {
      const realIds = allDisplayedQuestions
        .map((q) => q.id)
        .filter((id): id is string => Boolean(id) && !String(id).startsWith('local-'));

      if (realIds.length > 0) {
        const { error } = await supabase.from('questions').delete().in('id', realIds);
        if (error) {
          setFeedback(`Erro ao excluir todas as questões: ${error.message}`);
          return;
        }
      }

      const keysToHide = allDisplayedQuestions.map((q, idx) => String(q.id || `idx-${idx}`));
      setDeletedQuestionIds((prev) => Array.from(new Set([...prev, ...keysToHide])));
      setCreatedBatchQuestions([]);
      setExpandedQuestionId(null);
      setFeedback('Todas as questões cadastradas foram excluídas.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao excluir questões.');
    } finally {
      setDeletingAllQuestions(false);
    }
  };

  const applyQuestionToForm = (item: ParsedBatchQuestion) => {
    const contextText = `${item.statement}\n${item.options.join('\n')}`;
    const resolved = resolveSubjectAndArticleAndTheme(
      contextText,
      item.subjectId || undefined,
      item.article,
      item.subtheme
    );

    const detectedBancaYear = extractBancaAndYear(contextText);
    const correctIdx = item.correctIndex >= 0 ? item.correctIndex : -1;
    const enrichedExplanation = item.explanation || '';

    setFullManualQuestionText('');
    setStatement(item.statement || '');
    setArticlesAndThemes(resolved.combined);
    setBancaAndYear(item.bancaAndYear ?? detectedBancaYear);
    setSelectedSubjectId(item.subjectId || resolved.subjectId || '');
    setOptionsText(formatOptionsForTextarea(item.options));
    setCorrectAnswer(correctIdx >= 0 ? String.fromCharCode(65 + correctIdx) : '');
    setExplanation(enrichedExplanation);
  };


  // BATCH_DRAFT_SYNC_V1
  const draftGeneration = useRef(0);

  const clearCompletedBatchDraft = (): Promise<void> => {
    if (!draftUserId) return Promise.resolve();

    draftGeneration.current += 1;
    const userId = draftUserId;

    setDraftSaving(true);

    const operation = draftOperations.current
      .catch(() => undefined)
      .then(async () => {
        await deleteBatchDraft(userId);
        setDraftSavedAt('');
        setDraftError('');
      })
      .catch(error => {
        setDraftError(
          'Não foi possível excluir o rascunho local. ' +
          'As questões já cadastradas continuam no banco. ' +
          (error instanceof Error ? error.message : String(error))
        );
      })
      .finally(() => {
        setDraftSaving(false);
      });

    draftOperations.current = operation;
    return operation;
  };

  const resetQuestionForm = () => {
    if (visualUploadLock.current) return;
    if (batchQueue.length > 0 && !recoveredDraft) {
      void clearCompletedBatchDraft();
    }
    setBatchQueue([]);
    setEditingPendingQuestionId(null);
    setBatchIndex(0);
    setBatchSourcePdf(null);
    setBatchFileName('');
    setFullManualQuestionText('');
    setStatement('');
    setArticlesAndThemes('');
    setBancaAndYear('');
    setSelectedSubjectId(availableSubjects[0]?.id ?? '');
    setOptionsText('(A) \n(B) \n(C) \n(D) \n(E) ');
    setCorrectAnswer('');
    setExplanation('');
    setFeedback('');
  };

  const handleAnalyzeQuestionFile = async (file: File) => {
    if (visualUploadLock.current) return;
    if (draftLoading || recoveredDraft) {
      setFeedback('Resolva primeiro o rascunho de importação existente.');
      return;
    }
    if (savingBatch || importingBatch || saving) return;

    if (
      batchQueue.length > 0 &&
      !await uiConfirm('Substituir as questões ainda presentes na fila por outro arquivo?')
    ) return;
    setImportingBatch(true);
    setFeedback('');

    try {
      const text = await extractQuestionFileText(file);
      const rawItems = splitAndParseQuestionsBatch(text, availableSubjects);

// VISUAL_QUEUE_INTEGRATION_V1
const visualPending = rawItems.filter(
  item => item.visualReviewRequired
);

      const items = await Promise.all(
        rawItems.map(async (q) => {
          if (q.visualReviewRequired) {
            return {
              ...q,
              originalAnswerIndex: q.correctIndex >= 0
                ? q.correctIndex
                : undefined,
              correctIndex: -1,
              answerConfirmed: false,
              answerSource: 'pending' as const,
              answerReason: 'Conferencia visual obrigatoria.',
              lexAnalysis: {
                version: 1 as const,
                status: 'pending' as const,
              },
              importIntegrity: {
                version: 1 as const,
                status: 'review_required' as const,
                issues: q.visualReviewReasons ?? [],
              },
            };
          }
          const questionText = `${q.statement}\n${q.options.join('\n')}`;

          const confirmed = await confirmMetadataExternal({
            text: questionText,
            subjectHint: q.subjectName,
            subjectsList: availableSubjects,
            existingLaws: visibleExistingLaws,
          });

          const resolved = resolveSubjectAndArticleAndTheme(
            questionText,
            confirmed.subjectId || q.subjectId || undefined,
            confirmed.article || q.article,
            confirmed.subtheme || ((q as any).subtheme)
          );

          const detectedBancaYear = extractBancaAndYear(questionText);

          let correctIndex = -1;
          let answerConfirmed = false;
          let answerSource: 'pdf' | 'ai' | 'pending' = 'pending';
          let answerReason = 'Nenhum gabarito confirmado foi encontrado.';
          let aiExplanation = '';
let lexAnalysis: LexStoredAnalysis = {
  version: 1,
  status: 'pending',
};
let legalClassification: LegalQuestionClassification = {
  version: 1,
  status: 'pending',
  subject: resolved.subjectName || q.subjectName || '',
  devices: [],
};

          try {
            const result = await analyzeQuestionWithLex({
              statement: q.statement,
              options: q.options,
              banca: detectedBancaYear || undefined,
              subject: resolved.subjectName || q.subjectName,
            });

            const analysis = result.analysis;
            const aiIndex = analysis.isConfirmed
              ? analysis.correctLetter.charCodeAt(0) - 65
              : -1;

            if (q.correctIndex >= 0 && q.correctIndex < q.options.length) {
              if (analysis.isConfirmed && aiIndex !== q.correctIndex) {
                answerReason = `Conflito: o PDF indica ${String.fromCharCode(65 + q.correctIndex)}, mas a IA indicou ${analysis.correctLetter}. Revisão necessária.`;
              } else {
                correctIndex = q.correctIndex;
                answerConfirmed = true;
                answerSource = 'pdf';
                answerReason = analysis.isConfirmed
                  ? 'Gabarito extraído do PDF e compatível com a análise da IA.'
                  : 'Gabarito extraído do PDF. A IA não conseguiu confirmar ou contradizer a resposta.';
              }
            } else if (
              analysis.isConfirmed &&
              aiIndex >= 0 &&
              aiIndex < q.options.length
            ) {
              correctIndex = aiIndex;
              answerConfirmed = true;
              answerSource = 'ai';
              answerReason = `Gabarito confirmado pela LEX STUDIUM (${result.providerUsed}), com fundamentação jurídica.`;
            } else {
              answerReason = 'A LEX STUDIUM não confirmou uma única alternativa com segurança. Questão pendente.';
            }

            if (answerConfirmed && analysis.isConfirmed && aiIndex === correctIndex) {
  lexAnalysis = {
    version: 1,
    status: 'ready',
    analyzedAt: new Date().toISOString(),
    provider: result.providerUsed,
    correctLetter: analysis.correctLetter,
    generalExplanation: analysis.generalExplanation,
    alternatives: analysis.alternatives,
    legalBasis: analysis.legalBasis,
    // LEX_ADVANCED_STORAGE_V1
    bankTraps: analysis.bankTraps ?? [],
    deadlines: analysis.deadlines ?? [],
    exceptions: analysis.exceptions ?? [],
    lawReference: analysis.lawReference,
    lawVerified: false,
  };

  legalClassification = {
    version: 1,
    status: analysis.devices?.filter(
      device => device.role === 'primary'
    ).length === 1 ? 'identified' : 'review_required',
    subject: resolved.subjectName || q.subjectName || '',
    topic: resolved.theme || analysis.topic || undefined,
    examBoard: analysis.banca || detectedBancaYear || undefined,
    examYear: /^\d{4}$/.test(analysis.year)
      ? Number(analysis.year)
      : undefined,
    devices: (analysis.devices ?? []).map(device => ({
      ...device,
      verified: false,
    })),
    classifiedAt: new Date().toISOString(),
    classifiedBy: 'ai',
  };
              aiExplanation = [
                analysis.generalExplanation,
                ...analysis.alternatives.map(
                  (alternative) => `Alternativa ${alternative.letter}: ${alternative.explanation}`
                ),
                `Fundamentação jurídica: ${analysis.legalBasis}`,
              ].filter(Boolean).join('\n\n');
            }
          } catch (error) {
            if (q.correctIndex >= 0 && q.correctIndex < q.options.length) {
              correctIndex = q.correctIndex;
              answerConfirmed = true;
              answerSource = 'pdf';
              answerReason = 'Gabarito extraído do PDF. A análise da IA falhou e não foi usada para alterar a resposta.';
            } else {
              answerReason = `Análise da IA indisponível; gabarito pendente. ${error instanceof Error ? error.message : String(error)}`;
            }
          }

          return {
            ...q,
            bancaAndYear: detectedBancaYear || [
              legalClassification.examBoard,
              legalClassification.examYear,
            ].filter(Boolean).join(' '),
            originalAnswerIndex:
              Number.isInteger(q.correctIndex) &&
              q.correctIndex >= 0 &&
              q.correctIndex < q.options.length
                ? q.correctIndex
                : undefined,
            correctIndex,
            answerConfirmed,
            answerSource,
            answerReason,
            subjectId: resolved.subjectId || q.subjectId,
            subjectName: resolved.subjectName,
            article: resolved.article,
            topic: resolved.theme,
          subtopic: resolved.theme,
            explanation: aiExplanation || q.explanation || '',
lexAnalysis,
legalClassification,
          };
        })
      );

      if (items.length === 0) {
        setFeedback('Nenhuma questão estruturada foi encontrada no arquivo.');
        return;
      }

      draftGeneration.current += 1;
      setDraftSavedAt('');
      setBatchSourcePdf(
        /\.pdf$/i.test(file.name) ? file : null
      );
      setBatchFileName(file.name);
      setBatchResult(null);
      const sourceDocumentId = crypto.randomUUID();
      const sourceItems = items.map(item => ({
        ...item,
        sourceDocumentId,
      }));
      setBatchQueue(sourceItems);
      if (visualPending.length > 0) {
        console.info(
          'Questoes aguardando conferencia visual:',
          visualPending.map(q => q.originalQuestionNumber)
        );
      }
      const firstVisualIndex = sourceItems.findIndex(
        item => item.visualReviewRequired
      );

      const initialIndex = firstVisualIndex >= 0
        ? firstVisualIndex
        : 0;

      setVisualOnlyPending(firstVisualIndex >= 0);
      setBatchIndex(initialIndex);
      applyQuestionToForm(sourceItems[initialIndex]);
      setFeedback(
        `${items.length} questão(ões) extraída(s) de "${file.name}". ` +
        'Confira os enunciados, alternativas, matérias, artigos e gabaritos antes de cadastrar.'
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao carregar arquivo.');
    } finally {
      setImportingBatch(false);
    }
  };

  
  // BATCH_IMPORT_SAFETY_V1
  const captureBatchEdits = (): ParsedBatchQuestion[] => {
const currentSplit = splitArticlesAndThemes(articlesAndThemes) as { article?: string; theme?: string }; void currentSplit;
      const updatedQueue = batchQueue.map((item, idx) => {
        if (idx !== batchIndex) return item;
        const currentOpts = item.visualReviewRequired
          ? parseVisualOptions(optionsText, item.options.length)
          : parseOptionsFromTextarea(optionsText);

        const visualContentChanged = Boolean(item.visualReviewRequired) && (
          statement.trim() !== item.statement.trim() ||
          JSON.stringify(currentOpts) !== JSON.stringify(item.options)
        );

        if (visualContentChanged) {
          return {
            ...item,
            statement: statement.trim(),
            options: currentOpts.length ? currentOpts : item.options,
            correctIndex: -1,
            answerConfirmed: false,
            answerSource: 'pending' as const,
            answerReason: 'Conteudo visual alterado. Nova conferencia obrigatoria.',
            explanation: '',
            lexAnalysis: {
              version: 1 as const,
              status: 'pending' as const,
            },
            legalClassification: undefined,
            visualAssets: (item.visualAssets ?? []).map(asset => ({
              ...asset,
              verified: false,
            })),
            importIntegrity: {
              version: 1 as const,
              status: 'review_required' as const,
              issues: ['Conteudo alterado. Confira novamente as alternativas e imagens.'],
            },
          };
        }
        const resolvedAnswerIndex = resolveCorrectIndex(correctAnswer, currentOpts.length);
        const editedCorrectIndex = Number.isInteger(resolvedAnswerIndex)
          ? resolvedAnswerIndex
          : -1;
        const answerWasEdited = editedCorrectIndex !== item.correctIndex;
        const metadataWasEdited =
          bancaAndYear.trim() !== (
            item.bancaAndYear ??
            extractBancaAndYear(`${item.statement}\n${item.options.join('\n')}`)
          ).trim();

        const contentWasEdited =
          metadataWasEdited ||
          answerWasEdited ||
          (statement.trim()) !== item.statement ||
          JSON.stringify(normalizeOptions(currentOpts)) !==
            JSON.stringify(normalizeOptions(item.options)) ||
          (selectedSubjectId) !== item.subjectId ||
          (((currentSplit as any)?.article ?? '') || item.article) !== item.article ||
          (((currentSplit as any)?.theme ?? '') || item.subtheme) !== item.subtheme;

        // LEX_ANALYSIS_REUSE_V1
        const explanationWasEdited =
          explanation.trim() !== (item.explanation || '').trim();
        return {
          ...item,
          bancaAndYear: bancaAndYear.trim(),
          subjectName: availableSubjects.find(
            subject => subject.id === selectedSubjectId
          )?.name || '',
          correctIndex: editedCorrectIndex,
          answerConfirmed: editedCorrectIndex >= 0 &&
            ((item.visualReviewRequired || Boolean(item.importIntegrity))
              ? !answerWasEdited &&
                item.answerConfirmed === true &&
                item.answerSource === 'manual'
              : answerWasEdited || item.answerConfirmed === true),
          answerSource: editedCorrectIndex < 0
            ? 'pending'
            : answerWasEdited
              ? item.visualReviewRequired ? 'pending' : 'manual'
              : (item.answerSource ?? 'pending'),
          answerReason: editedCorrectIndex < 0
            ? (
                !answerWasEdited && item.answerReason
                  ? item.answerReason
                  : 'Nenhum gabarito informado ou confirmado.'
              )
            : answerWasEdited
              ? item.visualReviewRequired
                ? 'Gabarito alterado. Confirmacao visual obrigatoria.'
                : 'Gabarito informado ou corrigido manualmente durante a revisão da importação.'
              : item.answerReason,
          statement: statement.trim(),
          article: ((currentSplit as any)?.article ?? '') || item.article,
          subtheme: ((currentSplit as any)?.theme ?? '') || item.subtheme,
          subjectId: selectedSubjectId,
          options: currentOpts,
          explanation: (item.visualReviewRequired && answerWasEdited) || (contentWasEdited && !explanationWasEdited)
            ? ''
            : explanation.trim(),
lexAnalysis: contentWasEdited
  ? { version: 1 as const, status: 'pending' as const }
  : item.lexAnalysis,
legalClassification: contentWasEdited
  ? undefined
  : item.legalClassification,
        };
      });

      
    return updatedQueue;
  };

  useEffect(() => {
    if (
      !isAdmin ||
      !draftUserId ||
      draftLoading ||
      recoveredDraft ||
      importingBatch ||
      savingBatch ||
      saving ||
      separatingQuestion ||
      batchQueue.length === 0 ||
      batchIndex < 0 ||
      batchIndex >= batchQueue.length
    ) {
      return;
    }

    const snapshot: BatchDraft = {
      version: 1,
      userId: draftUserId,
      fileName: batchFileName,
      sourcePdf: batchSourcePdf,
      queue: captureBatchEdits(),
      index: batchIndex,
      form: {
        fullManualQuestionText,
        statement,
        optionsText,
        correctAnswer,
        explanation,
        articlesAndThemes,
        bancaAndYear,
        selectedSubjectId,
      },
      updatedAt: new Date().toISOString(),
    };

    let cancelled = false;
    const generation = draftGeneration.current;

    setDraftSaving(true);

    const operation = draftOperations.current
      .catch(() => undefined)
      .then(async () => {
        if (
          cancelled ||
          generation !== draftGeneration.current
        ) return;

        await saveBatchDraft(snapshot);

        if (!cancelled) {
          setDraftSavedAt(new Date().toISOString());
          setDraftError('');
        }
      })
      .catch(error => {
        if (!cancelled) {
          setDraftError(
            error instanceof Error
              ? error.message
              : 'Falha no salvamento automático.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setDraftSaving(false);
        }
      });

    draftOperations.current = operation;

    return () => {
      cancelled = true;
    };
  }, [
    isAdmin,
    draftUserId,
    draftLoading,
    recoveredDraft,
    importingBatch,
    savingBatch,
    saving,
    separatingQuestion,
    batchQueue,
    batchIndex,
    batchFileName,
    batchSourcePdf,
    fullManualQuestionText,
    statement,
    optionsText,
    correctAnswer,
    explanation,
    articlesAndThemes,
    bancaAndYear,
    selectedSubjectId,
  ]);

  const handleRestoreBatchDraft = () => {
    if (
      !recoveredDraft ||
      recoveredDraft.userId !== draftUserId ||
      saving ||
      savingBatch ||
      importingBatch
    ) return;

    const draft = recoveredDraft;

    setBatchQueue(draft.queue);
    setBatchIndex(draft.index);
    setBatchSourcePdf(draft.sourcePdf ?? null);
    setBatchFileName(draft.fileName);
    setEditingPendingQuestionId(null);
    setBatchResult(null);

    setFullManualQuestionText(draft.form.fullManualQuestionText);
    setStatement(draft.form.statement);
    setOptionsText(draft.form.optionsText);
    setCorrectAnswer(draft.form.correctAnswer);
    setExplanation(draft.form.explanation);
    setArticlesAndThemes(draft.form.articlesAndThemes);
    setBancaAndYear(draft.form.bancaAndYear);
    setSelectedSubjectId(draft.form.selectedSubjectId);

    setRecoveredDraft(null);
    setFeedback('Rascunho recuperado com sucesso.');
    setTab('new_question');
    setQuestionEntryTab('batch');
  };

  const handleDiscardBatchDraft = async () => {
    if (
      !draftUserId ||
      !recoveredDraft ||
      draftSaving ||
      saving ||
      savingBatch ||
      importingBatch
    ) return;

    if (!await uiConfirm(
      'Descartar definitivamente o rascunho de importação?'
    )) return;

    setDraftSaving(true);

    try {
      draftGeneration.current += 1;
      await draftOperations.current;
      await deleteBatchDraft(draftUserId);

      setRecoveredDraft(null);
      setDraftSavedAt('');
      setDraftError('');
      setFeedback('Rascunho descartado.');
    } catch (error) {
      setDraftError(
        error instanceof Error
          ? error.message
          : 'Falha ao descartar rascunho.'
      );
    } finally {
      setDraftSaving(false);
    }
  };

  const visualNavigationIndexes = batchQueue
    .map((item, index) => ({ item, index }))
    .filter(({ item }) =>
      !visualOnlyPending ||
      (
        item.visualReviewRequired &&
        (item.importIntegrity?.status !== 'complete' || item.answerConfirmed !== true || item.answerSource !== 'manual')
      )
    )
    .map(({ index }) => index);

  const previousVisualIndex = [...visualNavigationIndexes]
    .reverse()
    .find(index => index < batchIndex);

  const nextVisualIndex = visualNavigationIndexes
    .find(index => index > batchIndex);

  const currentVisualAssets =
    batchQueue[batchIndex]?.visualAssets;

  useEffect(() => {
    let cancelled = false;
    setVisualUrls({});

    void Promise.all(
      (currentVisualAssets ?? []).map(async asset => {
        if (!asset.storagePath) return;

        try {
          const url = await getQuestionAssetUrl(asset.storagePath);

          if (!cancelled && typeof url === 'string') {
            setVisualUrls(previous => ({
              ...previous,
              [asset.id]: url,
            }));
          }
        } catch (error) {
          console.error('Falha na previa visual:', error);
        }
      })
    );

    return () => {
      cancelled = true;
    };
  }, [currentVisualAssets]);

  const attachVisualCrop = async (crop: PdfVisualCrop) => {
    if (
      visualUploadLock.current ||
      !isAdmin ||
      saving ||
      savingBatch ||
      importingBatch ||
      !batchSourcePdf
    ) return;

    const queue = captureBatchEdits();
    const index = batchIndex;
    const item = queue[index];

    if (!item || !item.sourceDocumentId) {
      setVisualFeedback('Documento de origem indisponivel.');
      return;
    }

    const optionIndex = visualTarget.startsWith('option-')
      ? Number(visualTarget.slice(7))
      : undefined;

    if (
      optionIndex !== undefined &&
      (!Number.isInteger(optionIndex) ||
       optionIndex < 0 ||
       optionIndex >= item.options.length)
    ) {
      setVisualFeedback('Alternativa invalida.');
      return;
    }

    const targetLabel = optionIndex !== undefined
      ? 'Alternativa ' + String.fromCharCode(65 + optionIndex)
      : visualTarget === 'support_text'
        ? 'Texto de apoio'
        : 'Enunciado';

    if (!await uiConfirm(
      'Vincular o recorte da pagina ' +
      crop.pageNumber +
      ' a questao ' +
      (item.originalQuestionNumber ?? index + 1) +
      ' - ' + targetLabel + '?'
    )) return;

    visualUploadLock.current = true;
    setVisualUploading(true);
    setVisualFeedback('Enviando recorte original...');

    try {
      const uploaded = await uploadQuestionAsset(
        crop.blob,
        item.sourceDocumentId
      );

      const asset: QuestionVisualAsset = {
        id: crypto.randomUUID(),
        kind: 'pdf_crop',
        placement: optionIndex !== undefined
          ? 'option'
          : visualTarget === 'support_text'
            ? 'support_text'
            : 'statement',
        optionIndex,
        storagePath: uploaded.path,
        sourcePage: crop.pageNumber,
        sourceRegion: crop.region,
        verified: false,
        order: item.visualAssets?.length ?? 0,
      };

      setBatchQueue(previous => previous.map((entry, i) =>
        i === index &&
        entry.sourceDocumentId === item.sourceDocumentId &&
        entry.originalQuestionNumber === item.originalQuestionNumber
          ? {
              ...item,
              visualReviewRequired: true,
              correctIndex: -1,
              answerConfirmed: false,
              answerSource: 'pending',
              answerReason: 'Novo recorte anexado. Nova conferencia obrigatoria.',
              explanation: '',
              lexAnalysis: {
                version: 1,
                status: 'pending',
              },
              legalClassification: undefined,
              visualAssets: [
                ...(item.visualAssets ?? []).map(asset => ({ ...asset, verified: false })),
                asset,
              ],
              sourcePageNumbers: Array.from(new Set([
                ...(entry.sourcePageNumbers ?? []),
                crop.pageNumber,
              ])),
              importIntegrity: {
                version: 1,
                status: 'review_required',
                issues: ['Conferencia visual pendente.'],
              },
            }
          : entry
      ));

      setCorrectAnswer('');
      setExplanation('');
      setVisualFeedback('Recorte vinculado. Conferencia pendente.');
    } catch (error) {
      setVisualFeedback(
        error instanceof Error ? error.message : String(error)
      );
    } finally {
      visualUploadLock.current = false;
      setVisualUploading(false);
    }
  };

  // LEX_VISUAL_ADMIN_V1
  const analyzeVerifiedVisualQuestion = async (
    item: ParsedBatchQuestion,
    index: number
  ) => {
    if (visualUploadLock.current || !isAdmin) return;

    if (item.importIntegrity?.status !== 'complete') {
      setVisualFeedback('Confirme primeiro a integridade.');
      return;
    }

    visualUploadLock.current = true;
    setVisualUploading(true);
    setVisualFeedback('LEX STUDIUM analisando a questao e os recortes...');

    try {
      const images = await Promise.all(
        (item.visualAssets ?? []).map(async asset => {
          if (!asset.verified || !asset.storagePath) {
            throw new Error('Existe um recorte nao conferido.');
          }

          const url = await getQuestionAssetUrl(asset.storagePath);
          const response = await fetch(url);

          if (!response.ok) {
            throw new Error('Falha ao recuperar recorte.');
          }

          const blob = await response.blob();

          if (!['image/png', 'image/jpeg', 'image/webp'].includes(blob.type)) {
            throw new Error('Formato visual nao suportado.');
          }

          if (blob.size > 5 * 1024 * 1024) {
            throw new Error('Recorte superior a 5 MB.');
          }

          const data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();

            reader.onload = () => {
              const value = String(reader.result ?? '');
              const comma = value.indexOf(',');
              if (comma < 0) {
                reject(new Error('Imagem invalida.'));
                return;
              }
              resolve(value.slice(comma + 1));
            };

            reader.onerror = () => reject(
              new Error('Falha na leitura da imagem.')
            );

            reader.readAsDataURL(blob);
          });

          return {
            mimeType: blob.type,
            data,
            label: asset.placement === 'option'
              ? 'Imagem da alternativa ' +
                String.fromCharCode(65 + (asset.optionIndex ?? 0))
              : asset.placement === 'support_text'
                ? 'Imagem do texto de apoio'
                : 'Imagem do enunciado',
          };
        })
      );

      if (images.length === 0 && item.visualReviewRequired) {
        throw new Error(
          'Nenhum recorte vinculado. A analise visual permanece bloqueada.'
        );
      }

      const analysisOptions = item.options.map((option, i) =>
        option.trim() ||
        (
          (item.visualAssets ?? []).some(asset =>
            asset.placement === 'option' &&
            asset.optionIndex === i &&
            asset.verified
          )
            ? '[Consultar imagem da alternativa ' +
              String.fromCharCode(65 + i) + ']'
            : ''
        )
      );

      const result = await analyzeQuestionWithLex({
        statement: [item.supportText, item.statement].filter(Boolean).join('\n\n'),
        options: analysisOptions,
        subject: item.subjectName,
        banca: item.bancaAndYear,
        images,
      });

      const analysis = result.analysis;

      const suggestedIndex = analysis.isConfirmed
        ? analysis.correctLetter.charCodeAt(0) - 65
        : -1;

      const conflict =
        item.originalAnswerIndex !== undefined &&
        suggestedIndex >= 0 &&
        item.originalAnswerIndex !== suggestedIndex;

      const reliable =
        analysis.isConfirmed &&
        suggestedIndex >= 0 &&
        suggestedIndex < item.options.length &&
        !conflict;

      const comments = [
        analysis.generalExplanation,
        ...analysis.alternatives.map(alternative =>
          'Alternativa ' + alternative.letter + ': ' +
          alternative.explanation
        ),
        analysis.legalBasis
          ? 'Fundamentacao: ' + analysis.legalBasis
          : '',
      ].filter(Boolean).join('\n\n');

      const updated: ParsedBatchQuestion = {
        ...item,
        correctIndex: reliable ? suggestedIndex : -1,
        answerConfirmed: false,
        answerSource: reliable ? 'ai' : 'pending',
        answerReason: conflict
          ? 'Conflito entre o PDF e a LEX. Revisao obrigatoria.'
          : reliable
            ? 'Gabarito sugerido pela LEX. Aguarda confirmacao humana.'
            : 'A LEX nao confirmou uma resposta com seguranca.',
        explanation: comments,
        lexAnalysis: {
          version: 1,
          status: reliable ? 'ready' : 'review_required',
          analyzedAt: new Date().toISOString(),
          provider: result.providerUsed,
          correctLetter: reliable ? analysis.correctLetter : '',
          generalExplanation: analysis.generalExplanation,
          alternatives: analysis.alternatives,
          legalBasis: analysis.legalBasis,
          lawReference: analysis.lawReference,
          lawVerified: false,
          bankTraps: analysis.bankTraps ?? [],
          deadlines: analysis.deadlines ?? [],
          exceptions: analysis.exceptions ?? [],
        },
      };

      setBatchQueue(previous => previous.map((entry, i) =>
        i === index &&
        entry.sourceDocumentId === item.sourceDocumentId &&
        entry.originalQuestionNumber === item.originalQuestionNumber
          ? updated
          : entry
      ));

      setCorrectAnswer(reliable ? analysis.correctLetter : '');
      setExplanation(comments);

      setVisualFeedback(
        reliable
          ? 'LEX concluida. Gabarito sugerido: ' +
            analysis.correctLetter +
            '. Confira os comentarios.'
          : updated.answerReason ?? 'Revisao necessaria.'
      );

    } catch (error) {
      setVisualFeedback(
        'Falha na LEX: ' +
        (error instanceof Error ? error.message : String(error))
      );
    } finally {
      visualUploadLock.current = false;
      setVisualUploading(false);
    }
  };

  // ADMIN_TEXT_ONLY_V4
  const markTextOnly = async () => {
    if (visualUploadLock.current || visualUploading || saving || savingBatch || importingBatch || separatingQuestion) return;

    const queue = captureBatchEdits();
    const item = queue[batchIndex];

    if (!item) return;

    if ((item.visualAssets ?? []).length > 0) {
      setVisualFeedback('Existem recortes vinculados. Mantenha a conferencia visual.');
      return;
    }

    const opts = parseVisualOptions(optionsText, item.options.length);

    if (!statement.trim()) {
      setVisualFeedback('Preencha o enunciado completo conforme o PDF.');
      return;
    }

    if (opts.length < 2 || opts.length > 5 || opts.some(o => !o.trim())) {
      setVisualFeedback('Alternativas incompletas. Confira o PDF e preencha todas as alternativas identificadas, mantendo as letras originais.');
      return;
    }

    if (!await uiConfirm('Confirma que conferiu o PDF original e que o enunciado, as alternativas e o texto de apoio estao completos, sem imagens ou formulas ausentes?')) return;

    const updated: ParsedBatchQuestion = {
      ...item,
      statement: statement.trim(),
      options: opts,
      visualReviewRequired: false,
      visualReviewReasons: [],
      missingVisualOptionLetters: [],
      importIntegrity: {
        version: 1,
        status: 'complete',
        issues: [],
        verifiedAt: new Date().toISOString(),
      },
      correctIndex: -1,
      answerConfirmed: false,
      answerSource: 'pending',
      answerReason: 'Questao textual conferida manualmente.',
      explanation: '',
      lexAnalysis: { version: 1, status: 'pending' },
      legalClassification: undefined,
    };

    setBatchQueue(queue.map((entry, index) =>
      index === batchIndex ? updated : entry
    ));

    setCorrectAnswer('');
    setExplanation('');
    setVisualFeedback('Integridade textual confirmada. Iniciando LEX STUDIUM.');

    void analyzeVerifiedVisualQuestion(updated, batchIndex);
  };

  const confirmVisualIntegrity = (checked: boolean) => {
    if (
      visualUploadLock.current ||
      saving ||
      savingBatch ||
      importingBatch
    ) return;

    const queue = captureBatchEdits();
    const item = queue[batchIndex];
    if (!item) return;

    const assets = item.visualAssets ?? [];

    const missingOptions = item.options.some((option, index) =>
      !option.trim() &&
      !assets.some(asset =>
        asset.placement === 'option' &&
        asset.optionIndex === index &&
        Boolean(asset.storagePath)
      )
    );

    if (checked && (
      assets.length === 0 ||
      parseVisualOptions(optionsText, item.options.length).length !== item.options.length ||
      !item.statement.trim() ||
      missingOptions ||
      item.options.length < 2 ||
      item.options.length > 5 ||
      assets.some(asset => !asset.storagePath)
    )) {
      setVisualFeedback('Enunciado ou alternativas incompletos.');
      return;
    }

    const updated: ParsedBatchQuestion = {
      ...item,
      visualAssets: assets.map(asset => ({
        ...asset,
        verified: checked,
      })),
      correctIndex: -1,
      answerConfirmed: false,
      answerSource: 'pending',
      explanation: '',
      lexAnalysis: {
        version: 1,
        status: 'pending',
      },
      importIntegrity: {
        version: 1,
        status: checked ? 'complete' : 'review_required',
        issues: checked ? [] : ['Conferencia visual pendente.'],
        verifiedAt: checked ? new Date().toISOString() : undefined,
      },
    };

    setBatchQueue(queue.map((entry, index) =>
      index === batchIndex ? updated : entry
    ));

    setCorrectAnswer('');
    setExplanation('');

    if (checked) {
      void analyzeVerifiedVisualQuestion(updated, batchIndex);
    } else {
      setVisualFeedback('Conferencia reaberta. Analise anterior invalidada.');
    }
  };

  const navigateBatchQuestion = (targetIndex: number) => {
    if (visualUploadLock.current) return;
    setVisualFeedback('');
    if (savingBatch || importingBatch || saving) return;
    if (targetIndex < 0 || targetIndex >= batchQueue.length) return;

    const updated = captureBatchEdits();

    setBatchQueue(updated);
    setBatchIndex(targetIndex);
    applyQuestionToForm(updated[targetIndex]);
  };

  // VISUAL_SAVE_V2
  // VISUAL_INTEGRITY_V3
  const validateVisualSave = (item: ParsedBatchQuestion) => {
    const assets = item.visualAssets ?? [];

    if (!item.visualReviewRequired && assets.length === 0) return;

    const issues: string[] = [];

    if (!item.statement.trim()) {
      issues.push('Enunciado ausente');
    }

    if (item.options.length < 2 || item.options.length > 5) {
      issues.push('Quantidade de alternativas invalida');
    }

    if (!availableSubjects.some(subject => subject.id === item.subjectId)) {
      issues.push('Selecione uma materia valida');
    }

    if (item.importIntegrity?.status !== 'complete') {
      issues.push('Conferencia visual pendente');
    }

    if (!item.sourceDocumentId) {
      issues.push('Documento de origem ausente');
    }

    if (assets.length === 0) {
      issues.push('Nenhum recorte visual anexado');
    }

    assets.forEach((asset, index) => {
      const validPlacement = [
        'statement', 'support_text', 'option'
      ].includes(asset.placement);

      const validOption =
        asset.placement !== 'option' ||
        (
          Number.isInteger(asset.optionIndex) &&
          Number(asset.optionIndex) >= 0 &&
          Number(asset.optionIndex) < item.options.length
        );

      if (
        asset.verified !== true ||
        !asset.storagePath?.trim() ||
        !validPlacement ||
        !validOption
      ) {
        issues.push(`Recorte ${index + 1} invalido ou nao conferido`);
      }
    });

    item.options.forEach((option, index) => {
      const hasImage = assets.some(asset =>
        asset.placement === 'option' &&
        asset.optionIndex === index &&
        asset.verified === true &&
        Boolean(asset.storagePath?.trim())
      );

      if (!option.trim() && !hasImage) {
        issues.push(
          `Alternativa ${String.fromCharCode(65 + index)} sem texto ou imagem`
        );
      }
    });

    if (
      item.answerConfirmed !== true ||
      item.answerSource !== 'manual' ||
      !Number.isInteger(item.correctIndex) ||
      item.correctIndex < 0 ||
      item.correctIndex >= item.options.length
    ) {
      issues.push('Confirme explicitamente o gabarito visual');
    }

    if (issues.length > 0) {
      const number = item.originalQuestionNumber ?? '?';
      throw new Error(
        `Questao original ${number}: ${issues.join(' | ')}.`
      );
    }
  };

  const confirmVisualAnswer = async () => {
    if (
      visualUploadLock.current ||
      saving ||
      savingBatch ||
      importingBatch
    ) return;

    const queue = captureBatchEdits();
    const item = queue[batchIndex];

    if (!item || item.importIntegrity?.status !== 'complete') {
      setVisualFeedback('Conferencia visual pendente.');
      return;
    }

    const index = resolveCorrectIndex(correctAnswer, item.options.length);

    if (!Number.isInteger(index) || index < 0 || index >= item.options.length) {
      setVisualFeedback('Informe um gabarito valido.');
      return;
    }

    const letter = String.fromCharCode(65 + index);

    if (
      item.lexAnalysis?.status !== 'ready' ||
      item.lexAnalysis.correctLetter !== letter
    ) {
      setVisualFeedback('Execute a analise LEX e confira se o gabarito corresponde a analise.');
      return;
    }

    if (!await uiConfirm('Confirmar alternativa ' + letter + '?')) return;

    const updated: ParsedBatchQuestion = {
      ...item,
      correctIndex: index,
      answerConfirmed: true,
      answerSource: 'manual',
      answerReason: 'Gabarito confirmado na conferencia visual.',
    };

    setBatchQueue(queue.map((entry, i) =>
      i === batchIndex ? updated : entry
    ));

    setVisualFeedback('Gabarito confirmado: ' + letter);
  };

  const handleSaveAllBatchQuestions = async (onlyCurrent = false) => {
    if (visualUploadLock.current) return;
    if (!isAdmin || draftLoading || recoveredDraft) {
      setFeedback('Resolva primeiro a recuperação do rascunho.');
      return;
    }

    if (batchQueue.length === 0 || savingBatch || importingBatch || saving || separatingQuestion) return;
    setSavingBatch(true);
    setBatchResult(null);
    setFeedback('');
    let createdCount = 0;
    let duplicateCount = 0;
    const failedItems: ParsedBatchQuestion[] = [];
    const failureMessages: string[] = [];

    try {
      const updatedQueue = captureBatchEdits();
      setBatchQueue(updatedQueue);

      const existingList = allDisplayedQuestions.map((q) => ({
        statement: ((q as any).prompt ?? (q as any).statement ?? ''),
        options: q.payload?.options ?? [],
        visualAssets: q.payload?.visualAssets,
        supportText: q.payload?.supportText,
      }));

      const selectedQueue = onlyCurrent
        ? updatedQueue.filter((_, index) => index === batchIndex)
        : updatedQueue;

      for (const [itemIndex, item] of selectedQueue.entries()) {
        try {
        validateVisualSave(item);

        // ADMIN_ANSWER_GATE_V6B
        if (
          item.answerConfirmed !== true ||
          !Number.isInteger(item.correctIndex) ||
          item.correctIndex < 0 ||
          item.correctIndex >= item.options.length
        ) {
          throw new Error('Gabarito pendente. Confirme a resposta antes de cadastrar.');
        }
        // ADMIN_LEX_GATE_V7
        if (
          item.importIntegrity &&
          (
            item.importIntegrity.status !== 'complete' ||
            item.lexAnalysis?.status !== 'ready' ||
            item.lexAnalysis.correctLetter !== String.fromCharCode(65 + item.correctIndex)
          )
        ) {
          throw new Error('Conclua a conferencia e a analise LEX correspondente ao gabarito antes de cadastrar.');
        }

        const normalizedOptions = normalizeOptions(
          item.options
        );
        if (
          !item.statement.trim() ||
          normalizedOptions.length < 2 ||
          normalizedOptions.length > 5 ||
          (!item.visualReviewRequired && normalizedOptions.some(option => !option.trim()))
        ) {
          throw new Error('Enunciado ou alternativas incompletos.');
        }

        if (!availableSubjects.some(subject => subject.id === item.subjectId)) {
          throw new Error('Selecione uma matéria válida.');
        }

        if (
          item.answerConfirmed === true &&
          (
            !Number.isInteger(item.correctIndex) ||
            item.correctIndex < 0 ||
            item.correctIndex >= normalizedOptions.length
          )
        ) {
          throw new Error('Gabarito confirmado inválido.');
        }

        if (isExactDuplicateQuestion(existingList, { statement: item.statement, options: normalizedOptions, visualAssets: item.visualAssets, supportText: item.supportText })) {
          duplicateCount += 1;
          continue;
        }

        const resolved = resolveSubjectAndArticleAndTheme(
          `${item.statement}\n${normalizedOptions.join('\n')}`,
          item.subjectId || undefined,
          item.article,
          item.subtheme
        );
        const finalExplanation = item.explanation?.trim() || '';

        const payload = {
          ...(item.generatedOrigin ? {question_origin:'ai_generated',reference_board:item.generatedOrigin.referenceBoard||null,generated_at:item.generatedOrigin.generatedAt,generation_batch_id:item.generatedOrigin.batchId}:{}),
          subject_id: item.subjectId || null,
          statement: item.statement,
          options: normalizedOptions,
          correct_answer: item.answerConfirmed === true && item.correctIndex >= 0 && item.correctIndex < normalizedOptions.length
            ? String.fromCharCode(65 + item.correctIndex)
            : null,
          subject: resolved.subjectName,
          legislation: item.legalClassification?.status === 'identified'
            ? item.legalClassification.devices.find(device => device.role === 'primary')?.legislation || resolved.subjectName
            : resolved.subjectName,
          article: item.legalClassification?.status === 'identified'
            ? item.legalClassification.devices.find(device => device.role === 'primary')?.article || resolved.article
            : resolved.article,
          topic: resolved.theme,
          full_text: item.statement,
          explanation: finalExplanation,
          type: 'multiple_choice',
          legislation_date: '',
          active: true,
          payload: {
            options: normalizedOptions,
            correctIndex: item.answerConfirmed === true && item.correctIndex >= 0 && item.correctIndex < normalizedOptions.length
              ? item.correctIndex
              : -1,
            answerConfirmed: item.answerConfirmed === true && item.correctIndex >= 0 && item.correctIndex < normalizedOptions.length,
            answerSource: item.answerConfirmed === true && item.correctIndex >= 0 && item.correctIndex < normalizedOptions.length
              ? (item.answerSource ?? 'pending')
              : 'pending',
            answerReason: item.answerReason ?? 'Gabarito pendente de confirmação.',
            bancaAndYear: item.bancaAndYear,
            originalAnswerIndex: item.originalAnswerIndex,
            // VISUAL_PAYLOAD_V1
            originalQuestionNumber: item.originalQuestionNumber,
            sourceDocumentId: item.sourceDocumentId,
            sourcePageNumbers: item.sourcePageNumbers,
            visualAssets: item.visualAssets,
            supportText: item.supportText,
            supportTextId: item.supportTextId,
            importIntegrity: item.importIntegrity,
lexAnalysis: item.lexAnalysis?.status === 'ready'
  ? (
      item.lexAnalysis.correctLetter === String.fromCharCode(65 + item.correctIndex) &&
      item.answerConfirmed === true &&
      item.statement.trim() === item.statement &&
      item.options.length === normalizedOptions.length &&
      normalizeOptions(item.options).every(
        (option, index) => option === normalizedOptions[index]
      )
        ? item.lexAnalysis
        : { version: 1, status: 'review_required', lawVerified: false }
    )
  : (
      item.lexAnalysis ?? { version: 1, status: 'pending' }
    ),
legalClassification: item.legalClassification ?? {
  version: 1,
  status: 'pending',
  subject: resolved.subjectName,
  devices: [],
},
          },
        };

        Object.assign(
  payload.payload,
  linkQuestionLegalContent(
    applyLawPreferences(
      payload.payload as QuestionPayload,
      lawPreferences,
      visibleExistingLaws
    ),
    visibleExistingLaws
  )
);

let auditWarning = '';
        const insertQuestion = async () => await supabase.from('questions').insert(payload).select().single();
        let inserted: Awaited<ReturnType<typeof insertQuestion>> | undefined;
        if (item.generatedOrigin) {
          if (!draftUserId) throw new Error('Sessão inválida para auditoria.');
          const action = await proposeLexAction(draftUserId, 'import_generated_questions', { batchId: item.generatedOrigin.batchId, referenceBoard: item.generatedOrigin.referenceBoard });
          try {
            const outcome = await confirmAndExecuteLexAction(draftUserId, action.id, {
              import_generated_questions: async () => {
                inserted = await insertQuestion();
                if (inserted.error || !inserted.data?.id) throw new Error(inserted.error?.message || 'Cadastro não confirmado.');
                return { questionId: inserted.data.id, created: 1 };
              }
            });
            if (outcome.status !== 'executed' && !inserted) throw new Error(String(outcome.result?.message ?? 'Importação não executada.'));
          } catch (auditError) {
            if (!inserted?.data?.id || inserted.error) throw auditError;
            auditWarning = 'Questão cadastrada, mas auditoria não confirmada: ' + action.id;
          }
        } else { inserted = await insertQuestion(); }
        if (!inserted) throw new Error('Cadastro não executado.');
        const { data, error } = inserted;
        if (auditWarning) failureMessages.push(auditWarning);
        if (error) {
          throw new Error(error.message || 'Falha no cadastro.');
        }

        if (!data || !data.id) {
          throw new Error('O banco não confirmou a questão cadastrada.');
        }

        if (data) {
          createdCount += 1;
          existingList.push({ statement: item.statement, options: normalizedOptions, visualAssets: item.visualAssets, supportText: item.supportText });
          const createdObj = {
            ...data,
            full_text: data.full_text ?? item.statement,
            payload: data.payload ?? { options: normalizedOptions, correctIndex: item.correctIndex },
          } as Question;
          setCreatedBatchQuestions((prev) => [createdObj, ...prev]);
          try {
            onQuestionCreated?.(createdObj);
          } catch (notificationError) {
            console.error(
              'Questão cadastrada, mas houve falha ao atualizar a interface.',
              notificationError
            );
          }
        }
      
        } catch (itemError) {
          failedItems.push(item);

          const reason = itemError instanceof Error
            ? itemError.message
            : String(itemError);

          failureMessages.push(
            `Questão ${itemIndex + 1}: ${reason}`
          );
        }
      }

      setBatchResult({
        processed: selectedQueue.length,
        created: createdCount,
        duplicates: duplicateCount,
        failed: failedItems.length,
        messages: failureMessages,
      });

      const summary =
        `Importação: ${createdCount} cadastrada(s), ` +
        `${duplicateCount} duplicada(s), ` +
        `${failedItems.length} com falha.` + (failureMessages.some(message => message.startsWith('Questão cadastrada, mas auditoria')) ? ' Atenção: ' + failureMessages.filter(message => message.startsWith('Questão cadastrada, mas auditoria')).join(' | ') : '');

      if (onlyCurrent) {
        if (failedItems.length > 0) {
          setBatchQueue(updatedQueue);
          setFeedback(summary + ' ' + failureMessages.join(' | '));
          return;
        }

        const remaining = updatedQueue.filter((_, index) => index !== batchIndex);

        if (remaining.length > 0) {
          const nextIndex = Math.min(batchIndex, remaining.length - 1);
          setBatchQueue(remaining);
          setBatchIndex(nextIndex);
          applyQuestionToForm(remaining[nextIndex]);
        } else {
          resetQuestionForm();
        }

        setFeedback(summary);
        return;
      }

      if (failedItems.length > 0) {
        setBatchQueue(failedItems);
        setBatchIndex(0);
        applyQuestionToForm(failedItems[0]);

        setFeedback(
          summary + ' ' +
          failureMessages.join(' | ') +
          ' As questões com falha permanecem na fila.'
        );
      } else {
        resetQuestionForm();
        setFeedback(summary);
      }

    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao cadastrar questões.');
    } finally {
      setSavingBatch(false);
    }
  };

  const handleSaveSubject = async (e: FormEvent) => {
    e.preventDefault();
    if (!newSubjectName.trim()) {
      setFeedback('Informe o nome da matéria.');
      return;
    }
    setSavingSubject(true);
    setFeedback('');
    try {
      const { data, error } = await saveSubjectToSupabase(newSubjectName.trim());
      if (error) {
        setFeedback(`Erro ao salvar matéria: ${error}`);
        return;
      }
      const created: SubjectItem =
        data ?? {
          id: `subj-${Date.now()}`,
          name: newSubjectName.trim(),
        };
      setLocalSubjects((prev) => [...prev, created]);
      if (!selectedSubjectId) setSelectedSubjectId(created.id);
      onSubjectCreated?.(created);
      setNewSubjectName('');
      setFeedback('Matéria salva com sucesso.');
    } finally {
      setSavingSubject(false);
    }
  };

  const handleDeleteSubject = async (subj: SubjectItem) => {
    const idStr = String(subj.id);
    setDeletingSubjectId(idStr);
    setFeedback('');
    try {
      if (subj.id && !idStr.startsWith('subj-')) {
        const { error } = await supabase.from('subjects').delete().eq('id', subj.id);
        if (error) {
          setFeedback(`Erro ao excluir matéria: ${error.message}`);
          return;
        }
      }
      setDeletedSubjectIds((prev) => Array.from(new Set([...prev, idStr])));
      setLocalSubjects((prev) => prev.filter((item) => String(item.id) !== idStr));
      if (selectedSubjectId === idStr) {
        setSelectedSubjectId('');
      }
      setFeedback('Matéria removida.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao excluir matéria.');
    } finally {
      setDeletingSubjectId(null);
    }
  };

  const handleDeleteLawItem = async (law: LawArticleItem, fallbackKey: string) => {
    const key = String(law.id || fallbackKey);
    setLawFeedback('');
    try {
      if (law.id && !String(law.id).startsWith('local-art-')) {
        const { error } = await supabase.from('law_articles').delete().eq('id', law.id);
        if (error) {
          setLawFeedback(`Erro ao excluir arquivo/artigo: ${error.message}`);
          return;
        }
      }
      setDeletedLawIds((prev) => Array.from(new Set([...prev, key])));
      setLawFeedback('Item removido da lista de arquivos/artigos.');
    } catch (err) {
      setLawFeedback(err instanceof Error ? err.message : 'Erro ao excluir item.');
    }
  };

  const handleDeleteAllLaws = async () => {
    if (visibleExistingLaws.length === 0) return;
    setDeletingAllLaws(true);
    setLawFeedback('');
    try {
      const realIds = visibleExistingLaws
        .map((law) => law.id)
        .filter((id): id is string => Boolean(id) && !String(id).startsWith('local-art-'));

      if (realIds.length > 0) {
        const { error } = await supabase.from('law_articles').delete().in('id', realIds);
        if (error) {
          setLawFeedback(`Erro ao excluir todos os arquivos: ${error.message}`);
          return;
        }
      }

      const keysToHide = visibleExistingLaws.map((law, idx) => String(law.id || `law-${idx}`));
      setDeletedLawIds((prev) => Array.from(new Set([...prev, ...keysToHide])));
      setLawFeedback('Todos os arquivos/artigos foram excluídos.');
    } catch (err) {
      setLawFeedback(err instanceof Error ? err.message : 'Erro ao excluir todos os arquivos.');
    } finally {
      setDeletingAllLaws(false);
    }
  };

  // LAW_METADATA_FORM_V1
  const [lawVersionPdfState, setLawVersionPdfState] = useState<string>('original');
  const [lawVersionTextState, setLawVersionTextState] = useState<string>('original');
  const lawVersion = lawsSubTab === 'pdf' ? lawVersionPdfState : lawVersionTextState;
  const setLawVersion = lawsSubTab === 'pdf' ? setLawVersionPdfState : setLawVersionTextState;
  const [lawSourcePdfState, setLawSourcePdfState] = useState<string>('');
  const [lawSourceTextState, setLawSourceTextState] = useState<string>('');
  const lawSource = lawsSubTab === 'pdf' ? lawSourcePdfState : lawSourceTextState;
  const setLawSource = lawsSubTab === 'pdf' ? setLawSourcePdfState : setLawSourceTextState;
  const [lawReferenceDatePdfState, setLawReferenceDatePdfState] = useState<string>('');
  const [lawReferenceDateTextState, setLawReferenceDateTextState] = useState<string>('');
  const lawReferenceDate = lawsSubTab === 'pdf' ? lawReferenceDatePdfState : lawReferenceDateTextState;
  const setLawReferenceDate = lawsSubTab === 'pdf' ? setLawReferenceDatePdfState : setLawReferenceDateTextState;
  const [lawVerified, setLawVerified] = useState(false);

  useEffect(() => {
    setLawVerified(false);
  }, [lawTitlePdfState, lawMateriaPdfState, lawVersionPdfState, lawSourcePdfState, lawReferenceDatePdfState, lawRawTextPdfState, lawPdfPreview]);

  // LAW_TEXT_PREVIEW_V1
  const [lawTextPreview, setLawTextPreview] = useState<DetectedLawArticle[]>([]);
  const [lawTextVerified, setLawTextVerified] = useState(false);
  const [analyzingLawText, setAnalyzingLawText] = useState(false);
  // LAW_DRAFT_INTEGRATION_V1
  const [lawDraftUserId, setLawDraftUserId] = useState('');
  const [lawDraftReady, setLawDraftReady] = useState(false);
  const [discardingLawDraft, setDiscardingLawDraft] = useState(false);
  const [lawDraftStatus, setLawDraftStatus] = useState('');
  const restoringLawDraft = useRef(false);
  const lawDraftQueue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let active = true;

    async function recoverLawDraft() {
      try {
        const { data, error } = await supabase.auth.getUser();

        if (error || !data.user) {
          throw new Error('Usuario nao identificado.');
        }

        const userId = data.user.id;
        const [pdfDraft, textDraft] = await Promise.all([
          loadIsolatedLawImportDraft(userId, 'pdf'),
          loadIsolatedLawImportDraft(userId, 'text')
        ]);

        if (!active) return;

        setLawDraftUserId(userId);

        if (pdfDraft || textDraft) {
          restoringLawDraft.current = true;

          setLawMateriaPdfState(pdfDraft?.subject ?? '');
          setLawTitlePdfState(pdfDraft?.legislation ?? '');
          setLawRawTextPdfState(pdfDraft?.rawText ?? '');
          setLawSourcePdfState(pdfDraft?.officialSource ?? '');
          setLawReferenceDatePdfState(pdfDraft?.referenceDate ?? '');
          setLawVersionPdfState(pdfDraft?.lawVersion ?? 'original');

          setLawMateriaTextState(textDraft?.subject ?? '');
          setLawTitleTextState(textDraft?.legislation ?? '');
          setLawRawTextTextState(textDraft?.rawText ?? '');
          setLawSourceTextState(textDraft?.officialSource ?? '');
          setLawReferenceDateTextState(textDraft?.referenceDate ?? '');
          setLawVersionTextState(textDraft?.lawVersion ?? 'original');

          setLawPdfFile(pdfDraft?.file ?? null);
          setLawPdfPreview(pdfDraft?.articles ?? []);
          setLawTextPreview(textDraft?.articles ?? []);
          setLawVerified(false);
          setLawTextVerified(false);

          const preferred =
            pdfDraft && textDraft
              ? (pdfDraft.updatedAt >= textDraft.updatedAt
                  ? 'pdf'
                  : 'text')
              : (pdfDraft ? 'pdf' : 'text');

          setLawsSubTab(preferred);
          setLawCenterTab('import');

          setLawDraftStatus(
            'Importação recuperada. Nenhuma nova análise realizada.'
          );
        }

        setLawDraftReady(true);

      } catch (error) {
        if (active) {
          setLawDraftStatus(
            'Não foi possível recuperar o rascunho local.'
          );
          console.error('[Lei seca] Rascunho:', error);
        }
      }
    }

    void recoverLawDraft();

    return () => {
      active = false;
    };
  }, []);


  useEffect(() => {
    if (restoringLawDraft.current) return;

    setLawTextPreview([]);
    setLawTextVerified(false);
  }, [lawRawTextTextState, lawTitleTextState, lawMateriaTextState]);

  useEffect(() => {
    setLawTextVerified(false);
  }, [lawVersionTextState, lawSourceTextState, lawReferenceDateTextState, lawTextPreview]);

    // LAW_DRAFT_AUTOSAVE_V1
  useEffect(() => {
    if (!lawDraftReady || !lawDraftUserId || discardingLawDraft) return;

    if (restoringLawDraft.current) {
      restoringLawDraft.current = false;
      return;
    }

    if (
      analyzingLawPdf ||
      analyzingLawText ||
      savingLawPdf ||
      savingLaws
    ) return;

    const articles =
      lawsSubTab === 'pdf' ? lawPdfPreview : lawTextPreview;

    const hasDraftContent = Boolean(
      articles.length ||
      lawRawText.trim() ||
      lawMateria.trim() ||
      lawTitle.trim() ||
      lawSource.trim() ||
      lawReferenceDate.trim() ||
      lawVersion !== 'original' ||
      (lawsSubTab === 'pdf' && lawPdfFile)
    );

    if (!hasDraftContent) return;

    const draft: LawImportDraft = {
      version: 1,
      userId: lawDraftUserId,
      updatedAt: new Date().toISOString(),
      sourceType: lawsSubTab,
      file: lawsSubTab === 'pdf' ? lawPdfFile : null,
      rawText: lawRawText,
      subject: lawMateria,
      legislation: lawTitle,
      articles,
      officialSource: lawSource,
      referenceDate: lawReferenceDate,
      lawVersion
    };

    lawDraftQueue.current = lawDraftQueue.current
      .catch(() => undefined)
      .then(async () => {
        try {
          await saveIsolatedLawImportDraft(draft);
          setLawDraftStatus('Prévia salva neste navegador.');
        } catch (error) {
          console.error('[Lei seca] Salvamento local:', error);
          setLawDraftStatus('Falha ao salvar a prévia local.');
        }
      });

  }, [
    lawDraftReady,
    discardingLawDraft,
    lawDraftUserId,
    lawsSubTab,
    lawPdfPreview,
    lawTextPreview,
    lawPdfFile,
    lawRawText,
    lawMateria,
    lawTitle,
    lawSource,
    lawReferenceDate,
    lawVersion,
    analyzingLawPdf,
    analyzingLawText,
    savingLawPdf,
    savingLaws
  ]);

  const clearSavedLawDraft = async (
    sourceType: 'pdf' | 'text'
  ): Promise<boolean> => {
    if (!lawDraftUserId) return false;

    try {
      await lawDraftQueue.current;

      await discardIsolatedLawImportDraft(
        lawDraftUserId,
        sourceType
      );

      setLawDraftStatus('');
      return true;
    } catch (error) {
      console.error('[Lei seca] Limpeza local:', error);
      setLawDraftStatus(
        'Nao foi possivel remover o rascunho local.'
      );
      return false;
    }
  };

  

  const discardLawImportDraft = async () => {
    if (
      !lawDraftReady ||
      discardingLawDraft ||
      analyzingLawPdf ||
      analyzingLawText ||
      savingLawPdf ||
      savingLaws
    ) return;

    const sourceType = lawsSubTab;

    if (!await uiConfirm(
      `Descartar somente o rascunho ${sourceType === 'pdf' ? 'PDF' : 'Texto'}?`
    )) return;

    setDiscardingLawDraft(true);

    try {
      const cleared = await clearSavedLawDraft(sourceType);
      if (!cleared) return;

      if (sourceType === 'pdf') {
        setLawPdfPreview([]);
        setLawPdfFile(null);
        setLawVerified(false);
        setLawMateriaPdfState('');
        setLawTitlePdfState('');
        setLawRawTextPdfState('');
        setLawSourcePdfState('');
        setLawReferenceDatePdfState('');
        setLawVersionPdfState('original');
      } else {
        setLawTextPreview([]);
        setLawTextVerified(false);
        setLawMateriaTextState('');
        setLawTitleTextState('');
        setLawRawTextTextState('');
        setLawSourceTextState('');
        setLawReferenceDateTextState('');
        setLawVersionTextState('original');
      }

      setLawFeedback('');
    } finally {
      setDiscardingLawDraft(false);
    }
  };

const handlePreviewLawText = async () => {
    setLawTextPreview([]);
    setLawTextVerified(false);
    setLawFeedback('');

    const identity = detectLawIdentity(lawRawTextTextState);

    // LAW_AUTO_IDENTITY_V3
    const detectedTitle =
      identity?.title || lawTitleTextState.trim() || '';

    const detectedSubject =
      identity?.subject || lawMateriaTextState.trim() || '';

    if (!detectedTitle || !detectedSubject || !lawRawTextTextState.trim()) {
      setLawFeedback(
        'Informe a matéria, a legislação e o texto original.'
      );
      return;
    }

    setLawTitleTextState(detectedTitle);
    setLawMateriaTextState(detectedSubject);

    setAnalyzingLawText(true);

    try {
      // LAW_ADMIN_RESUME_V1
      const articles = await analyzeLawText({
        text: lawRawTextTextState,
        materia: detectedSubject,
        tituloLei: detectedTitle,
        localOnly: true,
        previousArticles: lawTextPreview,
      });

      if (articles.length === 0) {
        throw new Error('Nenhum artigo identificado.');
      }

      setLawTextPreview(
        sortLawArticles(
          articles.map((article, index) => ({
            ...article,
            sourceOrder: article.sourceOrder ?? index + 1
          }))
        )
      );
      setLawFeedback(`${articles.length} artigo(s) identificado(s). Confira a prévia antes de salvar.`);
    } catch (error) {
      setLawFeedback(
        error instanceof Error ? error.message : 'Erro ao identificar artigos.'
      );
    } finally {
      setAnalyzingLawText(false);
    }
  };

  // LAW_IMPORT_IDENTITY_V2

  const getImportedLawTitle = (
    article: DetectedLawArticle
  ): string => {
    const item = article as DetectedLawArticle & {
      titulo_lei?: string;
    };

    return item.titulo_lei?.trim() || lawTitleTextState.trim();
  };

  const getImportedLawIdentifier = (title: string) => {
    return title.normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  };

  const isFullyRevokedArticle = (
    article: DetectedLawArticle
  ): boolean => isRevokedLawArticle(article.texto_artigo);

  const describeImportedArticle = (
    article: DetectedLawArticle
  ) => {
    const title = getImportedLawTitle(article);
    const isAdct =
      /disposi[cç][oõ]es constitucionais transit[oó]rias/i
        .test(title);

    return [
      isAdct ? 'ADCT' : '',
      article.numero_artigo,
      isFullyRevokedArticle(article) ? '(Revogado)' : ''
    ].filter(Boolean).join(' ');
  };

  const detectedImportArticles = (
    lawsSubTab === 'pdf' ? lawPdfPreview : lawTextPreview
  );

  // LAW_INTEGRITY_REPORT_V1

  const lawIntegrity = useMemo(
    () => buildLawIntegrityReport(
      [...detectedImportArticles].sort(
        (a, b) =>
          (a.sourceOrder ?? 0) -
          (b.sourceOrder ?? 0)
      )
    ),
    [detectedImportArticles]
  );

  const revokedImportArticles = useMemo(
    () => detectedImportArticles.filter(isFullyRevokedArticle),
    [detectedImportArticles]
  );

  const activeImportArticles = useMemo(
    () => detectedImportArticles.filter(
      article => !isFullyRevokedArticle(article)
    ),
    [detectedImportArticles]
  );


  // LAW_EXPORT_DIAGNOSTIC_V1

  const exportLawImportDiagnostic = async () => {

    try {

      const { extractLawDevices } = await import(
        '../../services/lawDeviceService'
      );

      const articles = [...detectedImportArticles]
        .sort((a, b) =>
          (a.sourceOrder ?? 0) -
          (b.sourceOrder ?? 0)
        )
        .map(
        (article, index) => {

          const structure = extractLawDevices(
            article.numero_artigo,
            article.texto_artigo
          );

          return {
            ...article,
            importOrder: index + 1,
            legislation: getImportedLawTitle(article),
            fullyRevoked: isFullyRevokedArticle(article),
            structure
          };
        }
      );

      const diagnostic = {
        formatVersion: 1,
        exportedAt: new Date().toISOString(),
        application: 'STUDIUM',
        sourceType: lawPdfPreview.length
          ? 'pdf'
          : 'text',
        sourceFile: lawPdfPreview.length
          ? lawPdfFile?.name ?? null
          : null,
        subject: lawMateria,
        legislation: lawTitle,
        summary: {
          articles: articles.length,
          activeCandidates: activeImportArticles.length,
          fullyRevoked: revokedImportArticles.length,
          pendingReview: articles.filter(
            article => article.needsReview
          ).length,
          confidence: {
            alta: articles.filter(
              article => article.confidence === 'alta'
            ).length,
            media: articles.filter(
              article => article.confidence === 'media'
            ).length,
            baixa: articles.filter(
              article => article.confidence === 'baixa'
            ).length
          }
        },
        integrity: lawIntegrity,
        rawText: lawRawText,
        articles
      };

      const blob = new Blob(
        [JSON.stringify(diagnostic, null, 2)],
        { type: 'application/json;charset=utf-8' }
      );

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');

      link.href = url;
      link.download =
        'STUDIUM_DIAGNOSTICO_LEI_' +
        new Date().toISOString().replace(/[:.]/g, '-') +
        '.json';

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(
        () => URL.revokeObjectURL(url),
        1000
      );

      setLawFeedback(
        'Diagnóstico completo exportado com sucesso.'
      );

    } catch (error) {

      console.error(
        '[Lei seca] Falha na exportação:',
        error
      );

      setLawFeedback(
        'Não foi possível exportar o diagnóstico.'
      );
    }
  };

  const buildLawMetadata = () => {
    const title = lawTitle.trim();

    if (!title || !lawMateria.trim()) {
      throw new Error('Informe a matéria e o nome da legislação.');
    }

    if (!lawReferenceDate) {
      throw new Error('Informe a data de referência da redação.');
    }

    if (!lawSource.trim()) {
      throw new Error('Informe a fonte oficial da legislação.');
    }

    const identifier = title
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    return {
      law_identifier: identifier,
      law_version: `${lawVersion}:${lawReferenceDate}`,
      official_source: lawSource.trim(),
      is_verified: lawVerified,
      verified_at: lawVerified ? new Date().toISOString() : null,
      effective_date: null,
    };
  };

  const handleSaveLawArticles = async (e: FormEvent) => {
    e.preventDefault();
    const targetMateria = lawMateria.trim() || availableSubjects[0]?.name || 'Geral';
    if (!lawRawText.trim()) {
      setLawFeedback('Cole o texto da lei ou norma antes de salvar.');
      return;
    }
    const parsed = lawTextPreview.map(article => ({
      legislative_hierarchy: article.legislativeHierarchy ?? [],
      source_order: article.sourceOrder ?? null,
      is_revoked: isFullyRevokedArticle(article),
      materia: targetMateria,
      titulo_lei: getImportedLawTitle(article),
      numero_artigo: article.numero_artigo,
      texto_artigo: article.texto_artigo,
      tema: article.tema,
      subtema: article.subtema,
    }));
    if (parsed.length === 0) {
      setLawFeedback('Nenhum artigo identificado no texto.');
      return;
    }
    setSavingLaws(true);
    setLawFeedback('');
    try {
      const metadata = buildLawMetadata();

      const articlesWithMetadata = parsed.map(article => ({
        ...article,
        ...metadata,
        law_identifier: article.titulo_lei === lawTitle.trim()
          ? metadata.law_identifier
          : getImportedLawIdentifier(article.titulo_lei),
        is_verified: lawTextVerified,
        verified_at: lawTextVerified ? new Date().toISOString() : null,
      }));

      const { data, error } = await saveLawArticlesToSupabase(articlesWithMetadata);
      if (error) {
        setLawFeedback(`Erro ao salvar artigos: ${error}`);
        return;
      }
      if (data.length === 0) {
        throw new Error('O Supabase não confirmou o salvamento.');
      }

      const createdItems: LawArticleItem[] = data;

      onArticlesCreated?.(createdItems);
      setLawTextPreview([]);
      await clearSavedLawDraft('text');
      setLawMateriaTextState('');
      setLawTitleTextState('');
      setLawSourceTextState('');
      setLawReferenceDateTextState('');
      setLawVersionTextState('original');
      setLawTextVerified(false);
      setLawRawTextTextState('');
      setLawFeedback(`${createdItems.length} artigo(s) salvo(s) na base.`);
    } catch (error) {
      setLawFeedback(
        error instanceof Error ? error.message : 'Erro ao salvar legislação.'
      );
    } finally {
      setSavingLaws(false);
    }
  };

  const handleAnalyzeLawPdf = async (file: File) => {
    setLawPdfFile(file);
    setLawPdfPreview([]);
    setLawFeedback('');
    setAnalyzingLawPdf(true);

    try {
      setLawPdfProgress('Lendo arquivo PDF...');
      const extractedText = await extractLawPdfText(file, (_progress, message) => {
        setLawPdfProgress(message || 'Extraindo texto do PDF...');
      });

      const normalizedText = (extractedText || '').trim();
      if (!normalizedText) {
        throw new Error('Não foi possível extrair texto legível deste PDF. Tente outro arquivo ou use a aba de texto.');
      }

      setLawRawTextPdfState(normalizedText);

      const identity = detectLawIdentity(normalizedText, file.name);

      // LAW_AUTO_IDENTITY_PDF_V3
      const targetMateria =
        identity?.subject || lawMateriaPdfState.trim() || '';

      const tituloLei =
        identity?.title || lawTitlePdfState.trim() || '';

      if (targetMateria) setLawMateriaPdfState(targetMateria);
      if (tituloLei) setLawTitlePdfState(tituloLei);

      if (!targetMateria || !tituloLei) {
        throw new Error(
          'Legislação não identificada com segurança. Informe a matéria e o nome da legislação.'
        );
      }

      setLawMateriaPdfState(targetMateria);
      setLawTitlePdfState(tituloLei);

      let detectedLaws: DetectedLawArticle[] = [];
      try {
        detectedLaws = await analyzeLawText({
          text: normalizedText,
          localOnly: true,
          previousArticles: lawPdfPreview,
          materia: targetMateria,
          tituloLei,
        });
      } catch {
        detectedLaws = [];
      }

      if (!detectedLaws || detectedLaws.length === 0) {
        const fallbackSplit = splitLawTextIntoArticles(normalizedText, targetMateria, tituloLei);
        if (fallbackSplit.length > 0) {
          detectedLaws = fallbackSplit.map((item) => ({
            ...item,
            materia: item.materia,
            titulo_lei: item.titulo_lei,
            numero_artigo: item.numero_artigo,
            texto_artigo: item.texto_artigo,
            tema: 'Não classificado',
            subtema: 'Não classificado',
            confidence: 'baixa',
            needsReview: true,
          }));
        } else {
          throw new Error(
            'Nenhum artigo identificado com segurança. Confira o texto original ou utilize a importação por texto.'
          );
        }
      }

      setLawPdfPreview(
        sortLawArticles(
          detectedLaws.map((article, index) => ({
            ...article,
            sourceOrder: article.sourceOrder ?? index + 1
          }))
        )
      );
      setLawFeedback(`${detectedLaws.length} dispositivo(s) carregado(s) do PDF. Revise e salve.`);
    } catch (error) {
      setLawFeedback(error instanceof Error ? error.message : 'Erro ao carregar ou analisar o PDF.');
    } finally {
      setAnalyzingLawPdf(false);
      setLawPdfProgress('');
    }
  };

  const handleSaveLawPdfArticles = async () => {
    if (!lawPdfFile || lawPdfPreview.length === 0) {
      setLawFeedback('Selecione e carregue um PDF antes de salvar.');
      return;
    }

    setSavingLawPdf(true);
    setLawFeedback('');

    let uploadedPath: string | null = null;

    try {
      try {
        const uploaded = await uploadLawPdf(lawPdfFile);
        uploadedPath = uploaded.path;
      } catch {
        uploadedPath = null;
      }

      const metadata = buildLawMetadata();

      const articles = lawPdfPreview.map((article) => ({
        legislative_hierarchy: article.legislativeHierarchy ?? [],
        source_order: article.sourceOrder ?? null,
        is_revoked: isFullyRevokedArticle(article),
        ...metadata,
        materia: lawMateria.trim(),
        titulo_lei: getImportedLawTitle(article),
        law_identifier: getImportedLawTitle(article) === lawTitle.trim()
          ? metadata.law_identifier
          : getImportedLawIdentifier(getImportedLawTitle(article)),
        numero_artigo: article.numero_artigo.trim(),
        texto_artigo: article.texto_artigo.trim(),
        tema: article.tema || 'Dispositivo Legal',
        subtema: article.subtema || '',
        arquivo_pdf_path: uploadedPath,
      }));

      // LAW_IMPORT_VALIDATION_V1
      if (articles.some(article =>
        !article.numero_artigo ||
        !article.texto_artigo ||
        !article.titulo_lei.trim()
      )) {
        throw new Error(
          'Existem artigos incompletos. Confira a legislação antes de salvar.'
        );
      }

      const { data, error } = await saveLawArticlesToSupabase(articles);

      if (error) {
        throw new Error(error);
      }

      if (!data || data.length === 0) {
        throw new Error('O Supabase não confirmou o salvamento.');
      }

      const savedItems: LawArticleItem[] = data;

      onArticlesCreated?.(savedItems);
      setLawPdfPreview([]);
      setLawPdfFile(null);
      setLawRawTextPdfState('');
      await clearSavedLawDraft('pdf');
      setLawMateriaPdfState('');
      setLawTitlePdfState('');
      setLawSourcePdfState('');
      setLawReferenceDatePdfState('');
      setLawVersionPdfState('original');
      setLawVerified(false);
      setLawFeedback(`${savedItems.length} artigo(s) salvo(s) com sucesso.`);
    } catch (error) {
      if (uploadedPath) {
        try {
          await deleteLawPdf(uploadedPath);
        } catch {
          // Ignora falha na limpeza de rascunho.
        }
      }

      setLawFeedback(error instanceof Error ? error.message : 'Erro ao salvar os artigos.');
    } finally {
      setSavingLawPdf(false);
    }
  };

  const handleCreateQuestion = async (e: FormEvent) => {
    if (visualUploadLock.current) {
      e.preventDefault();
      return;
    }
    // ADMIN_IMPORT_GATE_V7
    if (
      batchQueue[batchIndex]?.visualReviewRequired ||
      batchQueue[batchIndex]?.importIntegrity
    ) {
      e.preventDefault();
      await handleSaveAllBatchQuestions(true);
      return;
    }
    e.preventDefault();

    if (draftLoading || (recoveredDraft && batchQueue.length > 0)) {
      setFeedback('Resolva primeiro o rascunho de importação existente.');
      return;
    }

    // INDIVIDUAL_SAVE_SAFETY_V1
    if (!isAdmin || saving || savingBatch || importingBatch || separatingQuestion) {
      return;
    }

    if (editingPendingQuestionId && batchQueue.length > 0) {
      setFeedback('Conclua a fila de importação antes de editar uma questão cadastrada.');
      return;
    }

    let workingStatement = statement.trim();
    let workingOptions = parseOptionsFromTextarea(optionsText);
    let workingCorrectAnswer = correctAnswer.trim();
    let workingExplanation = explanation.trim();

    if (fullManualQuestionText.trim() && (!workingStatement || workingOptions.length === 0)) {
      const parsed = parseRawQuestionBlock(fullManualQuestionText.trim());
      workingStatement = parsed.statement || fullManualQuestionText.trim();
      if (parsed.options.length > 0) workingOptions = parsed.options;
      if (parsed.correctLetter && !workingCorrectAnswer) workingCorrectAnswer = parsed.correctLetter;
      if (parsed.explanation && !workingExplanation) workingExplanation = parsed.explanation;
    }

    if (!workingStatement) {
      setFeedback('Preencha ou cole a questão antes de salvar.');
      return;
    }

    setSaving(true);
    setFeedback('');
    try {
      if (workingOptions.length < 2) {
        setFeedback('Informe pelo menos duas alternativas reais.');
        return;
      }

      const rawOpts = workingOptions;
      const normalizedOptions = normalizeOptions(rawOpts);

      if (
        normalizedOptions.length < 2 ||
        normalizedOptions.length > 5 ||
        normalizedOptions.some(option => !option.trim())
      ) {
        setFeedback('Informe entre duas e cinco alternativas válidas.');
        return;
      }

      if (!availableSubjects.some(subject => subject.id === selectedSubjectId)) {
        setFeedback('Selecione uma matéria válida antes de salvar.');
        return;
      }
      let correctIdx = resolveCorrectIndex(workingCorrectAnswer, normalizedOptions.length);

      if (
        workingCorrectAnswer &&
        (!Number.isInteger(correctIdx) || correctIdx < 0 || correctIdx >= normalizedOptions.length)
      ) {
        setFeedback('O gabarito informado não corresponde a uma alternativa válida.');
        return;
      }

      if (editingPendingQuestionId && (correctIdx < 0 || correctIdx >= normalizedOptions.length)) {
        setFeedback('Informe uma alternativa válida (A, B, C, D ou E) para confirmar o gabarito.');
        return;
      }

      const existingForDuplicateCheck = allDisplayedQuestions.filter((q) => String(q.id) !== String(editingPendingQuestionId)).map((q) => ({
        statement: ((q as any).prompt ?? (q as any).statement ?? ''),
        options: q.payload?.options ?? [],
        visualAssets: q.payload?.visualAssets,
        supportText: q.payload?.supportText,
      }));

      if (
        isExactDuplicateQuestion(existingForDuplicateCheck, {
          statement: workingStatement,
          options: normalizedOptions,
        })
      ) {
        setFeedback('Questão duplicada identificada.');
        return;
      }

      const currentSplit = splitArticlesAndThemes(articlesAndThemes) as { article?: string; theme?: string }; void currentSplit;
      const resolved = resolveSubjectAndArticleAndTheme(
        `${fullManualQuestionText}\n${workingStatement}\n${normalizedOptions.join('\n')}`,
        selectedSubjectId || undefined,
        (currentSplit as any)?.article ?? '',
        (currentSplit as any)?.theme ?? ''
      );

      const resolvedBancaYear = bancaAndYear || extractBancaAndYear(`${fullManualQuestionText}\n${workingStatement}`);
      let finalExplanation = workingExplanation;

      // LEX_MANUAL_ANALYSIS_V1

      let storedAnalysis: LexStoredAnalysis = {
        version: 1,
        status: 'pending',
      };

      let storedClassification: LegalQuestionClassification = {
        version: 1,
        status: 'pending',
        subject: resolved.subjectName,
        devices: [],
      };

      let answerSource: 'manual' | 'ai' | 'pdf' | 'pending' =
        correctIdx >= 0 ? 'manual' : 'pending';

      let answerReason = correctIdx >= 0
        ? 'Gabarito informado manualmente.'
        : 'Gabarito pendente de confirmação.';

      const queued = batchQueue[batchIndex];

      const canReuse = Boolean(
        queued &&
        queued.statement.trim() === workingStatement &&
        JSON.stringify(normalizeOptions(queued.options)) ===
          JSON.stringify(normalizedOptions) &&
        (queued.bancaAndYear ?? extractBancaAndYear(
          `${queued.statement}\n${queued.options.join('\n')}`
        )).trim() === resolvedBancaYear.trim() &&
        queued.answerConfirmed === true &&
        correctIdx >= 0 &&
        queued.correctIndex === correctIdx &&
        queued.subjectId === resolved.subjectId &&
        (queued.article || '') === (resolved.article || '') &&
        (queued.subtheme || '') === (resolved.theme || '') &&

        queued.lexAnalysis?.status === 'ready' &&
        queued.lexAnalysis.correctLetter ===
          String.fromCharCode(65 + correctIdx)
      );

      if (canReuse && queued?.lexAnalysis) {
        storedAnalysis = queued.lexAnalysis;

        storedClassification =
          queued.legalClassification ?? storedClassification;

        answerSource = queued.answerSource ?? answerSource;
        answerReason = queued.answerReason ?? answerReason;

        finalExplanation = workingExplanation;
      } else {
        try {
          const result = await analyzeQuestionWithLex({
            statement: workingStatement,
            options: normalizedOptions,
            banca: resolvedBancaYear || undefined,
            subject: resolved.subjectName,
          });

          const analysis = result.analysis;

          const letter = String(analysis.correctLetter || '')
            .trim().toUpperCase();

          const aiIndex = /^[A-E]$/.test(letter)
            ? letter.charCodeAt(0) - 65
            : -1;

          const reliable =
            analysis.isConfirmed === true &&
            analysis.confidence === 'alta' &&
            aiIndex >= 0 &&
            aiIndex < normalizedOptions.length &&
            analysis.alternatives.filter(
              item => item.correct === true
            ).length === 1 &&
            analysis.alternatives.some(
              item => item.correct === true &&
                item.letter.toUpperCase() === letter
            );

          if (correctIdx < 0 && reliable) {
            correctIdx = aiIndex;
            answerSource = 'ai';
            answerReason =
              'Gabarito identificado pela LEX com alta confiança.';
          }

          const agrees =
            reliable && correctIdx === aiIndex;

          if (correctIdx >= 0 && reliable && !agrees) {
            answerReason =
              'Divergência entre o gabarito informado e a análise da IA. Revisão necessária.';

            correctIdx = -1;
            answerSource = 'pending';
          }

          storedAnalysis = {
            version: 1,
            status: agrees ? 'ready' : 'review_required',
            analyzedAt: new Date().toISOString(),
            provider: result.providerUsed,
            correctLetter: letter,
            generalExplanation: analysis.generalExplanation,
            alternatives: analysis.alternatives,
            legalBasis: analysis.legalBasis,
            bankTraps: analysis.bankTraps ?? [],
            deadlines: analysis.deadlines ?? [],
            exceptions: analysis.exceptions ?? [],
            lawReference: analysis.lawReference,
            lawVerified: false,
          };

          storedClassification = {
            version: 1,
            status: analysis.devices?.filter(
              device => device.role === 'primary'
            ).length === 1
              ? 'identified'
              : 'review_required',
            subject: resolved.subjectName,
            topic: resolved.theme || analysis.topic,
            examBoard: analysis.banca || resolvedBancaYear,
            examYear: /^\d{4}$/.test(analysis.year)
              ? Number(analysis.year)
              : undefined,
            devices: (analysis.devices ?? []).map(device => ({
              ...device,
              verified: false,
            })),
            classifiedAt: new Date().toISOString(),
            classifiedBy: 'ai',
          };

          if (agrees) {
            finalExplanation = [
              workingExplanation,
              analysis.generalExplanation,
              ...analysis.alternatives.map(
                item => `Alternativa ${item.letter}: ${item.explanation}`
              ),
              `Fundamentação jurídica: ${analysis.legalBasis}`,
            ].filter(Boolean).join('\n\n');
          }
        } catch {
          storedAnalysis = {
            version: 1,
            status: 'error',
            errorMessage: 'Não foi possível concluir a análise da LEX.',
          };
        }
      }

      const primaryDevice =
        storedClassification.status === 'identified' ||
        storedClassification.status === 'verified'
          ? storedClassification.devices.find(
              device => device.role === 'primary'
            )
          : undefined;

      const payload = {
        subject_id: resolved.subjectId || null,
        statement: workingStatement,
        options: normalizedOptions,
        correct_answer: correctIdx >= 0 && correctIdx < normalizedOptions.length
          ? String.fromCharCode(65 + correctIdx)
          : null,
        subject: resolved.subjectName,
        legislation: primaryDevice?.legislation || resolved.subjectName,
        article: primaryDevice?.article || resolved.article,
        topic: resolved.theme,
        full_text: workingStatement,
        explanation: finalExplanation,
        type: 'multiple_choice',
        legislation_date: '',
        active: true,
        payload: {
          options: normalizedOptions,
          correctIndex: correctIdx >= 0 && correctIdx < normalizedOptions.length ? correctIdx : -1,
          answerConfirmed: correctIdx >= 0 && correctIdx < normalizedOptions.length,
          answerSource,
          answerReason,
          bancaAndYear: resolvedBancaYear,
          originalAnswerIndex: queued?.originalAnswerIndex,
          lexAnalysis: storedAnalysis,
          legalClassification: storedClassification,
        },
      };

      Object.assign(
  payload.payload,
  linkQuestionLegalContent(
    applyLawPreferences(
      payload.payload as QuestionPayload,
      lawPreferences,
      visibleExistingLaws
    ),
    visibleExistingLaws
  )
);

const { data, error } = editingPendingQuestionId
        ? await supabase.from('questions').update(payload).eq('id', editingPendingQuestionId).select().single()
        : await supabase.from('questions').insert(payload).select().single();
      if (error) {
        setFeedback(`Erro ao salvar questão: ${error.message}`);
        return;
      }
      if (!data || !data.id) {
        throw new Error('O banco não confirmou o cadastro da questão. A fila foi preservada.');
      }

      if (data) {
        const createdQuestion = {
          ...data,
          full_text: data.full_text ?? workingStatement,
          payload: data.payload ?? { options: normalizedOptions, correctIndex: correctIdx },
        } as Question;
                // PENDING_QUEUE_SYNC_V1
        setCreatedBatchQuestions((prev) => [
          createdQuestion,
          ...prev.filter(
            item => String(item.id) !== String(createdQuestion.id)
          ),
        ]);
        try {
          onQuestionCreated?.(createdQuestion);
        } catch (notificationError) {
          console.error(
            'Questão salva, mas houve falha ao atualizar a interface.',
            notificationError
          );
        }
      }

      if (editingPendingQuestionId) {
        resetQuestionForm();
        setFeedback(correctIdx >= 0 ? 'Questão atualizada e liberada para resolução.' : 'Questão atualizada, mas o gabarito permanece pendente.');
      } else if (batchQueue.length > 1) {
        const remaining = captureBatchEdits().filter((_, i) => i !== batchIndex);
        setBatchQueue(remaining);
        const targetIdx = Math.min(batchIndex, remaining.length - 1);
        setBatchIndex(targetIdx);
        applyQuestionToForm(remaining[targetIdx]);
        setFeedback(`Questão salva! Próxima questão carregada (${remaining.length} restante(s)).`);
      } else {
        resetQuestionForm();
        setFeedback(correctIdx >= 0 ? 'Questão cadastrada com sucesso.' : 'Questão cadastrada com gabarito pendente.');
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao salvar questão.');
    } finally {
      setSaving(false);
    }
  };

  // ADM12A_MANUAL_CONFIRMATION
  const handleManualPendingConfirmation = async () => {
    if (!isAdmin || !pendingReviewQuestion || pendingReviewSaving) {
      return;
    }

    const selected = pendingReviewQuestion;
    const options = selected.payload?.options ?? [];
    const letter = pendingReviewAnswer.trim().toUpperCase();
    const index = letter.charCodeAt(0) - 65;

    if (
      !/^[A-E]$/.test(letter) ||
      index < 0 ||
      index >= options.length
    ) {
      setPendingReviewFeedback(
        'Informe uma alternativa existente na questão.'
      );
      return;
    }

    if (!await uiConfirm(
      'Confirmar manualmente a alternativa ' + letter +
      '? A resposta será registrada como confirmação administrativa.'
    )) return;

    setPendingReviewSaving(true);
    setPendingReviewFeedback('');

    try {
      const {data: permission,error: permissionError} =
        await supabase.rpc('decorei_adm11_is_admin');

      if (permissionError || permission !== true) {
        throw new Error('Acesso administrativo negado.');
      }

      const {data: current,error: readError} = await supabase
        .from('questions')
        .select('*')
        .eq('id',selected.id)
        .single();

      if (readError || !current) {
        throw new Error(
          readError?.message || 'Questão indisponível.'
        );
      }

      if (
        JSON.stringify(current.payload?.options ?? []) !==
        JSON.stringify(options)
      ) {
        throw new Error(
          'As alternativas foram alteradas. Reabra a questão.'
        );
      }

      const nextPayload = {
        ...current.payload,
        options,
        correctIndex:index,
        answerConfirmed:true,
        answerSource:'manual',
        answerReason:
          'Gabarito confirmado manualmente pela administração.'
      };

      // Remove a análise anterior incompatível com o gabarito manual.
      delete nextPayload.lexAnalysis;

      const {data,error} = await supabase
        .from('questions')
        .update({
          correct_answer:letter,
          payload:nextPayload
        })
        .eq('id',selected.id)
        .eq('payload',JSON.stringify(current.payload))
        .select()
        .single();

      if (error || !data) {
        throw new Error(
          error?.message || 'Questão alterada por outro dispositivo.'
        );
      }

      const updated = {
        ...selected,
        ...data,
        payload:nextPayload
      } as Question;

      setCreatedBatchQuestions(previous => [
        updated,
        ...previous.filter(item =>
          String(item.id) !== String(updated.id)
        )
      ]);

      onQuestionCreated?.(updated);
      setPendingReviewQuestion(null);
      setPendingReviewAnswer('');
      setPendingReviewFeedback('');
      setFeedback('Gabarito confirmado manualmente.');

    } catch (error) {
      setPendingReviewFeedback(
        error instanceof Error ? error.message : String(error)
      );
    } finally {
      setPendingReviewSaving(false);
    }
  };

  const handleConfirmPendingQuestion = async () => {
    if (!pendingReviewQuestion || pendingReviewSaving) return;

    setPendingReviewSaving(true);
    setPendingReviewFeedback('');

    try {
      const selected = pendingReviewQuestion;
      const raw = selected as any;
      const options = Array.isArray(selected.payload?.options)
        ? selected.payload.options
        : Array.isArray(raw.options) ? raw.options : [];
      const questionStatement = String(raw.statement ?? selected.prompt ?? selected.full_text ?? '').trim();

      if (!questionStatement || options.length < 2) {
        throw new Error('A questão precisa ter enunciado e pelo menos duas alternativas.');
      }

      const images = await Promise.all(
        (selected.payload?.visualAssets ?? []).map(async asset => {
          if (!asset.storagePath) {
            throw new Error(
              'Imagem sem arquivo associado. Revise a importação.'
            );
          }

          const url = await getQuestionAssetUrl(asset.storagePath);
          const response = await fetch(url);

          if (!response.ok) {
            throw new Error('Não foi possível recuperar a imagem.');
          }

          const blob = await response.blob();

          if (
            !['image/png','image/jpeg','image/webp'].includes(blob.type) ||
            blob.size > 5 * 1024 * 1024
          ) {
            throw new Error('Imagem incompatível ou superior a 5 MB.');
          }

          const data = await new Promise<string>((resolve,reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const value = String(reader.result ?? '');
              resolve(value.slice(value.indexOf(',') + 1));
            };
            reader.onerror = () => reject(
              new Error('Falha na leitura da imagem.')
            );
            reader.readAsDataURL(blob);
          });

          return {
            label: 'Imagem da questao',
            mimeType:blob.type,
            data
          };
        })
      );
      const analysisResult = await analyzeQuestionWithLex({
        statement: questionStatement,
        options,
        images,
        banca: String(raw.exam_board ?? raw.banca ?? ''),
        year: raw.year ? String(raw.year) : undefined,
        subject: String(raw.subject ?? ''),
      });

      const analysis = analysisResult.analysis;
      const letter = String(analysis.correctLetter ?? '').trim().toUpperCase();
      const aiIndex = /^[A-E]$/.test(letter) ? letter.charCodeAt(0) - 65 : -1;
      const confirmedAlternatives = analysis.alternatives.filter((item) => item.correct === true);
      const aiIsReliable =
        analysis.isConfirmed === true &&
        analysis.confidence === 'alta' &&
        aiIndex >= 0 &&
        aiIndex < options.length &&
        confirmedAlternatives.length === 1 &&
        confirmedAlternatives[0].letter.toUpperCase() === letter;

      const manualLetter = pendingReviewAnswer.trim().toUpperCase();
      if (manualLetter && !/^[A-E]$/.test(manualLetter)) {
        throw new Error('Informe uma letra entre A e E ou deixe o campo vazio para usar a resposta da LEX.');
      }

      const manualConflicts = Boolean(manualLetter && aiIsReliable && manualLetter !== letter);
      const canConfirm = aiIsReliable && !manualConflicts;
      const finalIndex = canConfirm ? aiIndex : -1;
      const finalLetter = canConfirm ? letter : '';
      const answerReason = canConfirm
        ? manualLetter
          ? 'Gabarito informado manualmente e confirmado pela análise da LEX.'
          : 'Gabarito identificado pela LEX com alta confiança e uma única alternativa correta.'
        : manualConflicts
          ? `Divergência: resposta informada (${manualLetter}) diferente da resposta identificada pela LEX (${letter}). Mantida pendente.`
          : 'A LEX não conseguiu confirmar uma única alternativa com alta confiança. Mantida pendente.';

      const alternativeComments = analysis.alternatives
        .map((item) => `${item.letter}. ${item.correct === true ? 'Correta' : item.correct === false ? 'Incorreta' : 'Não confirmada'}: ${item.explanation}`)
        .join('\n');
      const finalExplanation = [
        analysis.generalExplanation,
        alternativeComments,
        analysis.legalBasis ? `Fundamentação jurídica: ${analysis.legalBasis}` : '',
      ].filter(Boolean).join('\n\n');

      const nextPayload = {
        ...(selected.payload ?? {}),
        lexAnalysis: {
          version: 1 as const,
          status: canConfirm
            ? 'ready' as const
            : 'review_required' as const,
          analyzedAt: new Date().toISOString(),
          provider: analysisResult.providerUsed,
          correctLetter: finalLetter,
          generalExplanation: analysis.generalExplanation,
          alternatives: analysis.alternatives,
          legalBasis: analysis.legalBasis,
          bankTraps: analysis.bankTraps ?? [],
          deadlines: analysis.deadlines ?? [],
          exceptions: analysis.exceptions ?? [],
          lawReference: analysis.lawReference,
          lawVerified: false,
        },
        legalClassification: {
          version: 1 as const,
          status: analysis.devices?.filter(
            device => device.role === 'primary'
          ).length === 1
            ? 'identified' as const
            : 'review_required' as const,
          subject: analysis.subject || selected.subject,
          topic: analysis.topic || selected.topic,
          examBoard: analysis.banca || selected.banca,
          examYear: /^\d{4}$/.test(analysis.year)
            ? Number(analysis.year)
            : undefined,
          devices: (analysis.devices ?? []).map(device => ({
            ...device,
            verified: false,
          })),
          classifiedAt: new Date().toISOString(),
          classifiedBy: 'ai' as const,
        },
        options,
        correctIndex: finalIndex,
        answerConfirmed: canConfirm,
        answerSource: canConfirm ? (manualLetter ? 'manual' : 'ai') : 'pending',
        answerReason,
      };

      const updatePayload = {
        correct_answer: finalLetter || null,
        explanation: finalExplanation,
        payload: nextPayload,
      };

      const { data, error } = await supabase
        .from('questions')
        .update(updatePayload)
        .eq('id', selected.id)
        .select()
        .single();

      if (error) throw new Error(error.message);
      if (!data) throw new Error('O banco não retornou a questão atualizada.');

      const updatedQuestion = {
        ...selected,
        ...data,
        payload: data.payload ?? nextPayload,
      } as Question;

      setCreatedBatchQuestions((prev) => {
        const exists = prev.some((item) => String(item.id) === String(updatedQuestion.id));
        return exists
          ? prev.map((item) => String(item.id) === String(updatedQuestion.id) ? updatedQuestion : item)
          : [updatedQuestion, ...prev];
      });
      onQuestionCreated?.(updatedQuestion);

      if (canConfirm) {
        setPendingReviewQuestion(null);
        setPendingReviewAnswer('');
        setPendingReviewFeedback('');
        setFeedback('Gabarito confirmado pela LEX. A questão foi liberada para resolução.');
      } else {
        setPendingReviewFeedback(`${answerReason} A questão continua pendente.`);
      }
    } catch (error) {
      setPendingReviewFeedback(error instanceof Error ? error.message : 'Erro ao analisar e confirmar o gabarito.');
    } finally {
      setPendingReviewSaving(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        Acesso restrito à área administrativa.
      </div>
    );
  }

  return (
    <div className="ds-admin ds-admin-finish w-full min-w-0 space-y-5">
      

      {generatedDrafts.length>0&&<DSButton type="button" disabled={draftLoading||Boolean(recoveredDraft)||batchQueue.length>0||savingBatch||importingBatch||saving} className="rounded-lg bg-sky-800 text-white px-3 py-2" onClick={()=>{
        const items:ParsedBatchQuestion[]=generatedDrafts.filter(q=>q.approved).map(q=>({statement:q.statement.trim(),options:q.options,correctIndex:q.suggestedCorrectIndex,answerConfirmed:true,answerSource:'ai',answerReason:'Nova análise LEX confirmou o gabarito sugerido.',explanation:q.explanation,article:q.article,subtheme:q.topic,subjectId:availableSubjects.find(s=>s.name.toLowerCase()===q.subject.toLowerCase())?.id??'',subjectName:q.subject,bancaAndYear:'',generatedOrigin:{referenceBoard:q.referenceBoard,generatedAt:q.generated_at,batchId:q.generation_batch_id}}));
        if(!items.length)return;setBatchQueue(items);setBatchIndex(0);setBatchFileName('Geradas no app · LEX STUDIUM');setTab('new_question');setQuestionEntryTab('batch');applyQuestionToForm(items[0]);onGeneratedLoaded?.();
      }}>Carregar {generatedDrafts.length} questões geradas para revisão</DSButton>}
      <section className="ds-admin-header rounded-xl border border-sky-400/20 space-y-4 st-admin-flat">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <SectionTitle className="text-lg font-bold text-slate-900">Painel Administrativo</SectionTitle>
            <p className="text-sm text-slate-600">
              Detecção automática de matéria, artigos/temas e banca/ano em arquivos e inserção manual.
            </p>
          </div>
          
        </div>

        <div className="ds-control-tabs" aria-label="Painel administrativo">
          <DSButton
            type="button"
            onClick={() => setTab('subjects')}
aria-pressed={tab === 'subjects'} className="ds-control-tab"
          >
            Matérias
          </DSButton>

          <DSButton
            type="button"
            onClick={() => setTab('new_question')}
aria-pressed={tab === 'new_question'} className="ds-control-tab"
          >
            Questões
          </DSButton>
          {/* ADM10A_NAVIGATION */}
          <DSButton
            type="button"
            onClick={() => setTab('management')}
            aria-pressed={tab === 'management'}
            className="ds-control-tab"
          >
            Gestão avançada
          </DSButton>

          <DSButton
            type="button"
            onClick={() => setTab('laws')}
aria-pressed={tab === 'laws'} className="ds-control-tab"
          >
            Arquivos
          </DSButton>

          <DSButton
            type="button"
            onClick={() => setTab('reports')}
aria-pressed={tab === 'reports'} className="ds-control-tab"
          >
            Reportes
          </DSButton>
<DSButton
            type="button"
            onClick={() => setTab('apis')}
aria-pressed={tab === 'apis'} className="ds-control-tab"
          >
            APIs
          </DSButton>
        </div>
      </section>
      {/* ADM10A_MANAGEMENT_CONTENT */}
      {tab === 'management' && (
        <AdminManagementPanel
          questions={allDisplayedQuestions}
          subjects={availableSubjects}
          laws={visibleExistingLaws}
          onUpdated={onQuestionCreated}
        />
      )}


      <section className="ds-admin-content rounded-xl border border-sky-400/20 st-admin-flat">
{tab === 'apis' && <ApiUsagePanel />}
        {tab === 'subjects' && (
          <div className="space-y-4 text-sm">
            <form
              onSubmit={handleSaveSubject}
              className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center gap-3 st-admin-flat"
            >
              <DSInput
                type="text"
                placeholder="Nome da matéria"
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
              />
              <DSButton
                type="submit"
                disabled={savingSubject}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {savingSubject ? 'Salvando...' : 'Salvar'}
              </DSButton>
              {feedback && <span className="text-xs text-slate-700 font-medium">{feedback}</span>}
            </form>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 st-admin-flat">
              <div className="font-semibold text-slate-900">
                Matérias cadastradas ({availableSubjects.length})
              </div>
              {availableSubjects.length === 0 ? (
                <p className="text-slate-500">Nenhuma matéria cadastrada.</p>
              ) : (
                <div className="divide-y divide-slate-200 bg-white rounded-lg border border-slate-200 st-admin-flat">
                  {availableSubjects.map((s) => (
                    <div
                      key={String(s.id)}
                      className="px-4 py-2.5 flex items-center justify-between gap-3"
                    >
                      <span className="font-medium text-slate-800">{s.name}</span>
                      <DSButton
                        type="button"
                        disabled={deletingSubjectId === String(s.id)}
                        onClick={() => void handleDeleteSubject(s)}
                        className="px-2.5 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-medium disabled:opacity-50 cursor-pointer"
                      >
                        {deletingSubjectId === String(s.id) ? 'Removendo...' : 'Excluir'}
                      </DSButton>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'new_question' && (
          <div className="space-y-6 text-sm st-admin-questions">
            <div className="st-admin-subtabs ds-control-segments">
              {(['manual', 'batch'] as const).map(entry => (
                <DSButton
                  key={entry}
                  type="button"
                  aria-pressed={questionEntryTab === entry}
                  disabled={
                    importingBatch || savingBatch || saving ||
                    (entry === 'manual' && batchQueue.length > 0)
                  }
                  onClick={() => setQuestionEntryTab(entry)} className="ds-control-segment"
                >
                  {entry === 'manual' ? 'Inserção manual' : 'Inserção em massa'}
                </DSButton>
              ))}
            </div>

            {batchQueue.length > 0 && (
              <p className="text-sm text-sky-200">
                Finalize ou descarte a fila antes de voltar à inserção manual.
              </p>
            )}
            <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 space-y-3">
              <div className="font-semibold text-amber-900">
                Questões pendentes de gabarito ({pendingDisplayedQuestions.length})
              </div>
              {pendingDisplayedQuestions.length === 0 ? (
                <p className="text-sm text-amber-800">Nenhuma questão aguardando confirmação.</p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {pendingDisplayedQuestions.map((q, idx) => (
                    <div key={String(q.id || `pending-${idx}`)} className="rounded-lg border border-amber-200 bg-white p-3">
                      <p className="font-medium text-slate-800">
                        {q.question_origin==='ai_generated'&&<span className="block text-xs text-sky-300">Gerada no app · LEX STUDIUM {q.reference_board&&'· Estilo '+q.reference_board}</span>}
                        {String((q as any).prompt ?? (q as any).statement ?? q.full_text ?? 'Enunciado não disponível.')}
                      </p>
                      <p className="mt-1 text-xs text-amber-800">
                        {q.payload?.answerReason || 'Gabarito ainda não confirmado.'}
                      </p>
                      <DSButton
                        type="button"
                        onClick={() => { setPendingReviewQuestion(q); setPendingReviewAnswer(''); setPendingReviewFeedback(''); }}
                        className="mt-3 px-3 py-2 rounded-lg bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800 cursor-pointer"
                      >
                        Revisar e confirmar gabarito
                      </DSButton>
                      <DSButton
                        type="button"
                        className="ds-control-action ds-control-danger mt-3 ml-2"
                        disabled={deletingQuestionId === String(q.id)}
                        onClick={() => void handleDeleteSingleQuestion(
                          q,String(q.id)
                        )}
                      >
                        Excluir questão pendente
                      </DSButton>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div
              hidden={questionEntryTab !== 'batch' && batchQueue.length === 0}
              className="st-admin-batch p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div>
                <div className="font-semibold text-slate-900">Upload de PDF ou DOCX</div>
                <div className="text-xs text-slate-600">
                  {batchFileName
                    ? `Arquivo: ${batchFileName} (${batchQueue.length} questão(ões) na fila)`
                    : 'Detecta matéria, artigos/temas e banca/ano automaticamente e preenche os campos uma questão por vez'}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(batchFileName || fullManualQuestionText || statement || batchQueue.length > 0) && (
                  <DSButton
                    type="button"
                    disabled={savingBatch || importingBatch || saving}
            onClick={async () => {
              if (
                batchQueue.length > 0 &&
                !await uiConfirm('Descartar todas as questões ainda presentes na fila?')
              ) return;

              if (
                draftLoading ||
                recoveredDraft ||
                saving ||
                savingBatch ||
                importingBatch
              ) return;

              resetQuestionForm();
            }}
                    className="px-3.5 py-2 rounded-lg bg-slate-200 text-slate-800 text-xs font-semibold hover:bg-slate-300 cursor-pointer"
                  >
                    Limpar
                  </DSButton>
                )}
                {batchQueue.length > 0 && (
              <DSButton
                type="button"
                disabled={savingBatch || importingBatch || saving}
                    onClick={() => void handleSaveAllBatchQuestions()}
                    className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    {savingBatch ? 'Salvando todas...' : `Salvar todas (${batchQueue.length})`}
                  </DSButton>
                )}
                <label className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer">
                  <span>{importingBatch ? 'Detectando matéria e artigo...' : 'Selecionar PDF ou DOCX'}</span>
                  <DSInput
                    type="file"
                    accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    disabled={importingBatch || savingBatch}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void handleAnalyzeQuestionFile(file);
                      }
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            
            {batchResult && (
              <section className="rounded-xl border border-sky-400/20 bg-[#0f1626] p-4 space-y-4">

                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-white">
                      Resultado da importação
                    </h3>
                    <p className="text-sm text-slate-300">
                      Resultado da última tentativa de cadastro.
                    </p>
                  </div>

                  <DSButton
                    type="button"
                    onClick={() => setBatchResult(null)}
                    className="px-4 py-2 border border-sky-400/20 text-slate-300"
                  >
                    Fechar
                  </DSButton>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">

                  {[
                    {
                      label: 'Processadas',
                      value: batchResult.processed,
                      color: 'text-white',
                    },
                    {
                      label: 'Cadastradas',
                      value: batchResult.created,
                      color: 'text-emerald-300',
                    },
                    {
                      label: 'Duplicadas',
                      value: batchResult.duplicates,
                      color: 'text-sky-300',
                    },
                    {
                      label: 'Com falha',
                      value: batchResult.failed,
                      color: 'text-rose-300',
                    },
                  ].map(metric => (
                    <div
                      key={metric.label}
                      className="rounded-lg border border-sky-400/15 bg-[#131e30] p-3"
                    >
                      <DS11MetricValue className={`text-2xl font-bold ${metric.color}`}>
                        {metric.value}
                      </DS11MetricValue>

                      <div className="text-sm text-slate-300">
                        {metric.label}
                      </div>
                    </div>
                  ))}
                </div>

                <div
                  className="flex h-2.5 overflow-hidden rounded-full bg-slate-800"
                  aria-label="Distribuição dos resultados da importação"
                >
                  {[
                    {
                      value: batchResult.created,
                      color: 'bg-emerald-500',
                    },
                    {
                      value: batchResult.duplicates,
                      color: 'bg-sky-400',
                    },
                    {
                      value: batchResult.failed,
                      color: 'bg-rose-400',
                    },
                  ].map(segment => (
                    <div
                      key={segment.color}
                      className={segment.color}
                      style={{
                        width: `${segment.value / Math.max(1, batchResult.processed) * 100}%`,
                      }}
                    />
                  ))}
                </div>

                {batchResult.failed > 0 ? (
                  <div className="space-y-3">

                    <h4 className="font-semibold text-rose-300">
                      Questões que precisam de atenção
                    </h4>

                    <div className="max-h-80 overflow-y-auto space-y-2">

                      {batchResult.messages.map((message, index) => (
                        <div
                          key={index}
                          className="rounded-lg border border-rose-400/20 bg-rose-950/20 p-3 text-rose-200"
                        >
                          {message}
                        </div>
                      ))}

                    </div>

                    {batchQueue.length > 0 && (
                      <>
                        <p className="text-sm text-slate-300">
                          As questões restantes estão disponíveis
                          para conferência e nova tentativa.
                        </p>

                        <DSButton
                          type="button"
                          disabled={savingBatch || importingBatch || saving}
                          onClick={() => void handleSaveAllBatchQuestions()}
                          className="ds-primary w-full sm:w-auto disabled:opacity-50"
                        >
                          {savingBatch
                            ? 'Salvando...'
                            : `Salvar questões restantes (${batchQueue.length})`}
                        </DSButton>
                      </>
                    )}

                  </div>
                ) : (
                  <p className="text-emerald-300 font-medium">
                    Importação finalizada sem falhas.
                  </p>
                )}

              </section>
            )}

{batchQueue.length > 1 && (
              <div className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                <span>
                  Editando questão <strong>{batchIndex + 1}</strong> de <strong>{batchQueue.length}</strong> do arquivo
                </span>
                <div className="flex items-center gap-2">
                  <DSButton
                    type="button"
                    disabled={batchIndex === 0 || savingBatch || importingBatch || saving}
                    onClick={() => {
                      const prevIdx = Math.max(0, batchIndex - 1);
                      navigateBatchQuestion(prevIdx);
                    }}
                    className="px-2.5 py-1 rounded bg-white border border-emerald-300 disabled:opacity-40 cursor-pointer"
                  >
                    Anterior
                  </DSButton>
                  <DSButton
                    type="button"
                    disabled={batchIndex >= batchQueue.length - 1 || savingBatch || importingBatch || saving}
                    onClick={() => {
                      const nextIdx = Math.min(batchQueue.length - 1, batchIndex + 1);
                      navigateBatchQuestion(nextIdx);
                    }}
                    className="px-2.5 py-1 rounded bg-white border border-emerald-300 disabled:opacity-40 cursor-pointer"
                  >
                    Próxima
                  </DSButton>
                </div>
              </div>
            )}

            {batchQueue.length > 0 && batchSourcePdf && (
  <section className="rounded-2xl border border-sky-400/25 bg-[#080f1e] p-4 space-y-5">
    <SectionTitle className="text-xl font-bold text-white">
      Conferência de integridade
    </SectionTitle>

    <div className="flex items-center justify-between gap-3">
      <DSButton
        type="button"
        disabled={previousVisualIndex === undefined || visualUploading}
        onClick={() => {
          if (previousVisualIndex !== undefined) {
            navigateBatchQuestion(previousVisualIndex);
          }
        }}
        className="ds-primary px-4"
      >
        Anterior
      </DSButton>

      <span className="text-white font-semibold">
        Questão {batchQueue[batchIndex]?.originalQuestionNumber ?? batchIndex + 1}
        {' '}| {batchIndex + 1} de {batchQueue.length}
      </span>

      <DSButton
        type="button"
        disabled={nextVisualIndex === undefined || visualUploading}
        onClick={() => {
          if (nextVisualIndex !== undefined) {
            navigateBatchQuestion(nextVisualIndex);
          }
        }}
        className="ds-primary px-4"
      >
        Próxima
      </DSButton>
    </div>

    <div className="flex flex-wrap items-center gap-4">
      <label className="flex items-center gap-2 text-slate-200">
        <DSInput
          type="checkbox"
          checked={visualOnlyPending}
          disabled={visualUploading}
          onChange={e => {
            setVisualOnlyPending(e.target.checked);

            if (e.target.checked) {
              const firstPending = batchQueue.findIndex(item =>
                item.visualReviewRequired &&
                (item.importIntegrity?.status !== 'complete' || item.answerConfirmed !== true || item.answerSource !== 'manual')
              );

              if (firstPending >= 0) {
                navigateBatchQuestion(firstPending);
              }
            }
          }}
        />
        Somente pendencias visuais
      </label>

      <span className="text-amber-300">
        {batchQueue.filter(item =>
          item.visualReviewRequired &&
          (item.importIntegrity?.status !== 'complete' || item.answerConfirmed !== true || item.answerSource !== 'manual')
        ).length} pendente(s)
      </span>
    </div>

    <div className="rounded-xl border border-sky-400/40 bg-sky-400/10 p-3 text-sky-200">
      Recorte destinado exclusivamente a questao
      {' '}{batchQueue[batchIndex]?.originalQuestionNumber ?? batchIndex + 1}.
      Confira a numeracao no PDF antes de vincular.
    </div>

    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
      <div className="min-w-0">
        <QuestionPdfViewer
          key={batchQueue[batchIndex]?.sourceDocumentId + ':' + batchIndex}
          file={batchSourcePdf}
          initialPage={batchQueue[batchIndex]?.sourcePageNumbers?.[0] ?? 1}
          onCrop={crop => void attachVisualCrop(crop)}
        />
      </div>

      <div className="min-w-0 space-y-4">
        <DS11StatusBox className={
          batchQueue[batchIndex]?.importIntegrity?.status === 'complete'
            ? 'rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-emerald-200'
            : 'rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-amber-200'
        }>
          <strong className="block mb-2">
            {batchQueue[batchIndex]?.importIntegrity?.status === 'complete'
              ? 'Integridade conferida'
              : 'Conferencia pendente'}
          </strong>
          Confira o conteúdo com o documento original.
          {batchQueue[batchIndex]?.visualReviewReasons?.map((reason, i) => (
            <p key={i}>{reason}</p>
          ))}
        </DS11StatusBox>

        <label className="block text-slate-200">
          Destino do próximo recorte
          <DSSelect
            value={visualTarget}
            disabled={visualUploading}
            onChange={e => setVisualTarget(e.target.value)}
            className="block w-full mt-2 rounded-lg bg-[#0f1626] border border-sky-400/25 p-3 text-white"
          >
            <option value="statement">Enunciado</option>
            <option value="support_text">Texto de apoio</option>
            {batchQueue[batchIndex]?.options.map((_, i) => (
              <option key={i} value={'option-' + i}>
                Alternativa {String.fromCharCode(65 + i)}
              </option>
            ))}
          </DSSelect>
        </label>

        <div className="rounded-xl bg-[#0f1626] p-4 space-y-3">
          <p className="text-white whitespace-pre-wrap">{statement}</p>

          {batchQueue[batchIndex]?.options.map((option, i) => (
            <div key={i} className="border border-sky-400/20 rounded-lg p-3 text-slate-200">
              <strong>({String.fromCharCode(65 + i)}) </strong>
              {option || 'Elemento visual pendente'}
            </div>
          ))}
        </div>

        <div className="rounded-xl bg-[#0f1626] p-4 space-y-2">
          <h3 className="font-semibold text-white">
            Recortes vinculados
          </h3>

          {(batchQueue[batchIndex]?.visualAssets ?? []).map(asset => (
            <div key={asset.id} className="border border-sky-400/20 rounded-lg p-3 text-slate-200">
              {asset.placement === 'option'
                ? 'Alternativa ' + String.fromCharCode(65 + (asset.optionIndex ?? 0))
                : asset.placement === 'support_text'
                  ? 'Texto de apoio'
                  : 'Enunciado'}
              {' | Página '}{asset.sourcePage}
              {' | '}{asset.verified ? 'Conferido' : 'Pendente'}
              {visualUrls[asset.id] && (
                <img
                  src={visualUrls[asset.id]}
                  alt="Recorte original do PDF"
                  className="mt-3 max-w-full rounded-lg bg-white"
                />
              )}
            </div>
          ))}

          {visualUploading && <p>Enviando recorte...</p>}
          {visualFeedback && <p>{visualFeedback}</p>}
        </div>

        {batchQueue[batchIndex] && !(batchQueue[batchIndex]?.visualAssets ?? []).length && (
          <DSButton type="button" disabled={visualUploading || saving || savingBatch || importingBatch || batchQueue[batchIndex]?.importIntegrity?.status === 'complete'} onClick={markTextOnly} className="ds-primary px-4 py-2">
            Conferi o PDF: questao exclusivamente textual
          </DSButton>
        )}
        <label className="flex items-start gap-3 rounded-xl border border-sky-400/25 p-4 text-slate-200">
          <DSInput
            type="checkbox"
            disabled={visualUploading}
            checked={batchQueue[batchIndex]?.importIntegrity?.status === 'complete'}
            onChange={e => {
              if (e.target.checked && !(batchQueue[batchIndex]?.visualAssets ?? []).length) {
                markTextOnly();
              } else {
                confirmVisualIntegrity(e.target.checked);
              }
            }}
          />
          Conferi o conteudo com o documento original, incluindo
          enunciado, alternativas e elementos visuais.
        </label>

        <div className="rounded-xl border border-sky-400/20 p-4 text-slate-300">
          {batchQueue[batchIndex]?.importIntegrity?.status !== 'complete' ? (
            <p>LEX STUDIUM: aguardando conferencia de integridade.</p>
          ) : (
            <div className="space-y-4">
              <h3 className="font-bold text-sky-300">
                LEX STUDIUM - {batchQueue[batchIndex]?.visualReviewRequired ? 'Analise visual' : 'Analise textual'}
              </h3>

              <DSButton
                type="button"
                disabled={visualUploading}
                className="ds-primary px-4 py-2"
                onClick={() => {
                  const item = captureBatchEdits()[batchIndex];
                  if (item) {
                    void analyzeVerifiedVisualQuestion(item, batchIndex);
                  }
                }}
              >
                {visualUploading ? 'Processando...' : 'Analisar com LEX'}
              </DSButton>

              {correctAnswer && (
                <p className="font-bold text-emerald-300">
                  Gabarito informado: {correctAnswer}
                </p>
              )}
              <DSButton
                type="button"
                disabled={visualUploading || saving || savingBatch}
                className="ds-primary px-4 py-2"
                onClick={confirmVisualAnswer}
              >
                Confirmar gabarito
              </DSButton>

              {batchQueue[batchIndex]?.answerConfirmed === true && (
                <p className="text-emerald-300">
                  Gabarito confirmado.
                </p>
              )}

              {explanation && (
                <div className="whitespace-pre-wrap text-slate-200 leading-relaxed">
                  {explanation}
                </div>
              )}

              {visualFeedback && <p>{visualFeedback}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  </section>
)}

<form onSubmit={handleCreateQuestion} className="space-y-4">

                {/* BATCH_DRAFT_STATUS_V1 */}
                {questionEntryTab === 'batch' && draftLoading && (
                  <p className="text-slate-300">
                    Verificando rascunhos de importação...
                  </p>
                )}

                {/* BATCH_DRAFT_PANEL_V2 */}
                {questionEntryTab === 'batch' && recoveredDraft && (
                  <section
                    aria-label="Recuperação da importação"
                    className="st-draft-recovery w-full min-w-0 space-y-3"
                  >
                    <div className="flex items-start gap-4">
                      <div className="flex shrink-0 items-center justify-center w-12 h-12 rounded-xl bg-sky-500/10 text-sky-300">
                        <svg
                          width="28"
                          height="28"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M3 12a9 9 0 1 0 9-9 9 9 0 0 0-6.7 3L3 9" />
                          <path d="M3 3v6h6" />
                          <path d="M12 7v5l3 2" />
                        </svg>
                      </div>

                      <div className="min-w-0">
                        <h3 className="text-xl font-bold text-white">
                          Importação não concluída
                        </h3>
                        <p className="mt-1 text-slate-300 leading-relaxed">
                          Encontramos uma fila de questões salva anteriormente.
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#101e33] border border-sky-400/15 p-4 sm:p-5 space-y-5">
                      <div className="min-w-0">
                        <p className="text-sm text-slate-300">
                          Arquivo importado
                        </p>
                        <p className="mt-1 text-lg font-semibold text-white break-words">
                          {recoveredDraft.fileName || 'Arquivo importado'}
                        </p>
                      </div>

                      <div className="border-t border-sky-400/15" />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                        <div className="min-w-0">
                          <p className="text-sm text-slate-300">
                            Questões na fila
                          </p>
                          <p className="mt-1 text-3xl font-bold text-sky-300">
                            {recoveredDraft.queue.length}
                          </p>
                        </div>

                        <div className="min-w-0">
                          <p className="text-sm text-slate-300">
                            Posição da revisão
                          </p>
                          <p className="mt-1 text-3xl font-bold text-white">
                            {recoveredDraft.index + 1} / {recoveredDraft.queue.length}
                          </p>
                        </div>

                        <div className="min-w-0">
                          <p className="text-sm text-slate-300">
                            Análises prontas
                          </p>
                          <p className="mt-1 text-3xl font-bold text-emerald-300">
                            {recoveredDraft.queue.filter(
                              item => item.lexAnalysis?.status === 'ready'
                            ).length}
                          </p>
                        </div>

                        <div className="min-w-0">
                          <p className="text-sm text-slate-300">
                            Análises pendentes
                          </p>
                          <p className="mt-1 text-3xl font-bold text-amber-300">
                            {recoveredDraft.queue.filter(
                              item => item.lexAnalysis?.status !== 'ready'
                            ).length}
                          </p>
                        </div>
                      </div>

                      <div className="border-t border-sky-400/15" />

                      <div className="space-y-1">
                        <p className="flex items-center gap-2 text-emerald-300 font-medium">
                          <span aria-hidden="true">✓</span>
                          Rascunho salvo automaticamente
                        </p>

                        <p className="text-sm text-slate-300">
                          Último salvamento: {
                            new Date(
                              recoveredDraft.updatedAt
                            ).toLocaleString('pt-BR')
                          }
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                      <DSButton
                        type="button"
                        disabled={draftSaving || saving || savingBatch || importingBatch}
                        onClick={handleRestoreBatchDraft}
                        className="ds-primary transition disabled:opacity-50"
                      >
                        Continuar de onde parei
                      </DSButton>

                      <DSButton
                        type="button"
                        disabled={draftSaving || saving || savingBatch || importingBatch}
                        onClick={() => void handleDiscardBatchDraft()}
                        className="ds-control-action ds-control-danger transition disabled:opacity-50"
                      >
                        {draftSaving
                          ? 'Processando...'
                          : 'Descartar rascunho'}
                      </DSButton>
                    </div>
                  </section>
                )}

                {batchQueue.length > 0 && !recoveredDraft && (
                  <div className="rounded-xl border border-sky-400/20 bg-[#101e33] p-3 text-sm">
                    {draftSaving
                      ? <span className="text-sky-300">Salvando rascunho...</span>
                      : draftSavedAt && !draftError
                        ? (
                          <span className="text-emerald-300">
                            Rascunho salvo automaticamente — {
                              new Date(draftSavedAt).toLocaleString('pt-BR')
                            }
                          </span>
                        )
                        : <span className="text-amber-300">Rascunho ainda não confirmado.</span>
                    }
                  </div>
                )}

                {draftError && (
                  <div role="alert" className="rounded-xl border border-amber-400/30 bg-amber-950/30 p-3 text-amber-200">
                    Atenção: {draftError}
                  </div>
                )}

              <div
                hidden={questionEntryTab !== 'manual' || batchQueue.length > 0}
                className="st-admin-manual p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">Inserção manual completa (separação automática)</div>
                    <div className="text-xs text-slate-600">
                      Cole a questão toda: separa enunciado, alternativas A–E, gabarito, banca e ano, matéria e artigos/temas, e comenta certas e erradas.
                    </div>
                  </div>
                  <DSButton
                    type="button"
                    disabled={separatingQuestion}
                    onClick={() => void handleSeparateManualQuestionWithAi()}
                    className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {separatingQuestion ? 'Separando...' : 'Separar questão'}
                  </DSButton>
                </div>
                <DSTextarea
                  rows={5}
                  value={fullManualQuestionText}
                  onChange={(e) => setFullManualQuestionText(e.target.value)}
                  placeholder="Cole aqui a questão inteira (enunciado, alternativas A-E, banca/ano, gabarito e comentários)..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
                />
              </div>

              <div
                hidden={questionEntryTab === 'batch' && batchQueue.length === 0}
                className="st-admin-editor grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200 st-admin-flat"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Matéria</label>
                  <DSSelect
                    disabled={visualUploading || savingBatch || saving}
                    value={selectedSubjectId}
                    onChange={(e) => setSelectedSubjectId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
                  >
                    <option value="">Selecionar matéria</option>
                    {availableSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </DSSelect>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Artigos e Temas</label>
                  <DSInput
                    type="text"
                    value={articlesAndThemes}
                    onChange={(e) => setArticlesAndThemes(e.target.value)}
                    placeholder="Ex.: Art. 312 — Crimes contra a Administração Pública"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Banca e Ano</label>
                  <DSInput
                    type="text"
                    value={bancaAndYear}
                    onChange={(e) => setBancaAndYear(e.target.value)}
                    placeholder="Ex.: VUNESP - 2024"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ENUNCIADO</label>
                <DSTextarea
                  rows={4}
                  disabled={visualUploading || savingBatch || saving}
                    value={statement}
                  onChange={(e) => setStatement(e.target.value)}
                  placeholder="Enunciado da questão..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ALTERNATIVAS</label>
                <DSTextarea
                  rows={5}
                  disabled={visualUploading || savingBatch || saving}
                    value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                  placeholder="(A) ...\n(B) ...\n(C) ...\n(D) ...\n(E) ..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Gabarito (A, B, C, D ou E)</label>
                  <DSInput
                    type="text"
                    value={correctAnswer}
                    disabled={visualUploading || savingBatch || saving}
                    onChange={(e) => {
                      setCorrectAnswer(e.target.value);
                      if (batchQueue[batchIndex]?.visualReviewRequired) {
                        setExplanation('');
                        setVisualFeedback(
                          'Gabarito alterado. Confirme novamente.'
                        );
                        setBatchQueue(previous =>
                          previous.map((item, index) =>
                            index === batchIndex
                              ? {
                                  ...item,
                                  answerConfirmed: false,
                                  answerSource: 'pending',
                                  explanation: '',
                                  lexAnalysis: {
                                    version: 1,
                                    status: 'pending',
                                  },
                                  legalClassification: undefined,
                                }
                              : item
                          )
                        );
                      }
                    }}
                    placeholder="Ex.: A"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Comentários das Alternativas (Certas e Erradas)
                  </label>
                  <DSTextarea
                    rows={5}
                    value={explanation}
                    disabled={visualUploading || savingBatch || saving}
                    onChange={(e) => setExplanation(e.target.value)}
                    placeholder="Comentário de cada alternativa (correta e incorretas)..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
                  />
                </div>
              </div>

              <div
                hidden={questionEntryTab === 'batch' && batchQueue.length === 0}
                className="st-admin-editor flex flex-wrap items-center gap-3"
              >
                <DSButton
                  type="submit"
                  disabled={saving || savingBatch || importingBatch || visualUploading || separatingQuestion}
                  className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Salvando...' : 'Cadastrar questão'}
                </DSButton>
                {feedback && <span className="text-xs font-medium text-slate-700">{feedback}</span>}
              </div>
            </form>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-sm st-admin-flat">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-slate-900">
                  Questões cadastradas ({confirmedDisplayedQuestions.length})
                </div>
                {allDisplayedQuestions.length > 0 && (
                  <DSButton
                    type="button"
                    disabled={deletingAllQuestions}
                    onClick={() => void handleDeleteAllQuestions()}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                  >
                    {deletingAllQuestions ? 'Excluindo todas...' : 'Excluir todas'}
                  </DSButton>
                )}
              </div>

              {confirmedDisplayedQuestions.length === 0 ? (
                <p className="text-slate-500">Nenhuma questão cadastrada.</p>
              ) : (
                <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
                  {confirmedDisplayedQuestions.map((q, idx) => {
                    const rowKey = String(q.id || `idx-${idx}`);
                    const isExpanded = expandedQuestionId === rowKey;
                    const qText = ((q as any).prompt || (q as any).statement || '');
                    const qOpts = q.payload?.options || [];
                    const qCorrect =
                      typeof ((q.payload as any)?.correctIndex) === 'number'
                        ? String.fromCharCode(65 + ((q.payload as any)?.correctIndex))
                        : typeof ((q as any).correct_option_index) === 'number'
                          ? String.fromCharCode(65 + ((q as any).correct_option_index))
                          : '';
                    const combinedMeta = formatArticlesAndThemes(q.article || 'Não identificado', ((q as any).subtheme) || '');

                    void detected;
                    return (
                      <div key={rowKey} className="rounded-lg border border-slate-200 bg-white st-admin-flat">
                        <div className="py-2.5 px-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <DSButton
                            type="button"
                            onClick={() => setExpandedQuestionId(isExpanded ? null : rowKey)}
                            className="ds-question-preview flex-1 min-w-0 text-left flex flex-col gap-2 cursor-pointer"
                          >
                            <span className="font-medium text-slate-800 line-clamp-2">
                              {isExpanded ? '▾ ' : '▸ '}
                              {qText}
                            </span>
                            <span className="ds-question-meta text-sm text-slate-500">
                              {q.legislation || 'Geral'} — {combinedMeta}
                            </span>
                          </DSButton>

                          <div className="flex items-center gap-2 shrink-0">
                            <DSButton
                              type="button"
                              onClick={() => setExpandedQuestionId(isExpanded ? null : rowKey)}
                              className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium cursor-pointer"
                            >
                              {isExpanded ? 'Recolher' : 'Expandir'}
                            </DSButton>
                            <DSButton
                              type="button"
                              disabled={deletingQuestionId === rowKey}
                              onClick={() => void handleDeleteSingleQuestion(q, rowKey)}
                              className="px-2.5 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-medium disabled:opacity-50 cursor-pointer"
                            >
                              {deletingQuestionId === rowKey ? 'Excluindo...' : 'Excluir'}
                            </DSButton>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="ds-question-reading px-4 pb-4 pt-4 border-t border-sky-400/20 space-y-3 text-slate-700">
                            <div>
                              <span className="font-semibold text-slate-900">Enunciado: </span>
                              <span className="whitespace-pre-line">{qText}</span>
                            </div>

                            {qOpts.length > 0 && (
                              <div className="space-y-1">
                                <div className="font-semibold text-slate-900">Alternativas:</div>
                                {qOpts.map((opt, optIdx) => (
                                  <div key={optIdx} className="pl-2">
                                    <strong>({String.fromCharCode(65 + optIdx)})</strong> {opt}
                                  </div>
                                ))}
                              </div>
                            )}

                            <div className="flex flex-wrap gap-4 pt-1">
                              {qCorrect && (
                                <div>
                                  <span className="font-semibold text-slate-900">Gabarito: </span>
                                  <span>{qCorrect}</span>
                                </div>
                              )}
                              <div>
                                <span className="font-semibold text-slate-900">Artigos e Temas: </span>
                                <span>{combinedMeta}</span>
                              </div>
                            </div>

                            {q.explanation && (
                              <div>
                                <div className="font-semibold text-slate-900 mb-0.5">
                                  Comentário / Explicação:
                                </div>
                                <div className="whitespace-pre-line">{q.explanation}</div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

                {tab === 'laws' && (
          <DS9SectionBox className="ds-page ds-panel space-y-5 text-slate-100">
            <header className="space-y-2">
              <SectionTitle className="font-bold text-sky-300">
                Central de arquivos
              </SectionTitle>
              <p className="text-slate-300">
                Gerenciamento da biblioteca legislativa
              </p>
            </header>

            <div className="ds-control-tabs" aria-label="Central legislativa">
              {([
                ['library', 'Biblioteca'],
                ['import', 'Importar legislação'],
                ['versions', 'Versões de estudo'],
                ['links', 'Vinculações'],
              ] as const).map(([id, label]) => (
                <DSButton
                  key={id}
                  type="button"
                  aria-pressed={lawCenterTab === id}
                  onClick={() => setLawCenterTab(id)}
                  className="ds-control-tab"
                >
                  {label}
                </DSButton>
              ))}
            </div>
          </DS9SectionBox>
        )}

        {tab === 'laws' && lawCenterTab === 'versions' && (
  <div className="mb-6">
    {lawPreferencesLoading ? (
      <p className="text-slate-500">
        Carregando versões legislativas...
      </p>
    ) : lawPreferencesError ? (
      <p role="alert" className="text-red-600">
        {lawPreferencesError}
      </p>
    ) : (
      <LawPreferencesPanel
        userId={lawPreferencesUserId}
        laws={visibleExistingLaws}
        preferences={lawPreferences}
        onSaved={setLawPreferences}
      />
    )}
  </div>
)}

{tab === 'laws' && lawCenterTab === 'import' && (
          <div className="ds-law-import space-y-5 text-sm">
            <div className="ds-import-methods ds-control-segments">
              <DSButton
                type="button"
                disabled={!lawDraftReady || discardingLawDraft || analyzingLawPdf || analyzingLawText || savingLawPdf || savingLaws}
                onClick={() => setLawsSubTab('pdf')}
                aria-pressed={lawsSubTab === 'pdf'} className="ds-control-segment"
              >
                Fazer upload de PDF
              </DSButton>
              <DSButton
                type="button"
                disabled={!lawDraftReady || discardingLawDraft || analyzingLawPdf || analyzingLawText || savingLawPdf || savingLaws}
                onClick={() => setLawsSubTab('text')}
                aria-pressed={lawsSubTab === 'text'} className="ds-control-segment"
              >
                Cadastrar por cópia de texto
              </DSButton>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4 st-admin-flat">
              <div className="font-semibold text-slate-900">
                {lawsSubTab === 'pdf'
                  ? 'Cadastrar artigos em PDF'
                  : 'Cadastrar por cópia de texto'}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <DSSelect
                  value={lawMateria}
                  onChange={(e) => setLawMateria(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm"
                >
                  <option value="">Selecionar matéria</option>
                  {lawMateria.trim() &&
                    !availableSubjects.some(s => s.name === lawMateria) && (
                      <option value={lawMateria}>
                        {lawMateria} (identificada automaticamente)
                      </option>
                    )}
                  {availableSubjects.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </DSSelect>
                <DSInput
                  type="text"
                  value={lawTitle}
                  onChange={(e) => setLawTitle(e.target.value)}
                  placeholder="Nome da Lei / Norma"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm"
                />
              </div>
              <DSInput
                type="text"
                value={detectedImportArticles.length
                  ? detectedImportArticles.map(describeImportedArticle).join(' | ')
                  : lawDetectedArticles}
                readOnly={detectedImportArticles.length > 0}
                onChange={(e) => setLawDetectedArticles(e.target.value)}
                placeholder="Artigos detectados (ex.: Art. 1º | Art. 5º)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm"
              />

                            
{/* LAW_IMPORT_IDENTITIES_V2 */}
              {detectedImportArticles.length > 0 && (
                <section className="rounded-xl border border-sky-400/30 bg-[#0f1626] p-4 space-y-3 text-slate-100">
                  <h3 className="font-bold text-sky-200">
                    Legislações identificadas automaticamente
                  </h3>

                  {Array.from(new Set(
                    detectedImportArticles.map(article => article.titulo_lei)
                  )).map(title => {
                    const group = detectedImportArticles.filter(
                      article => article.titulo_lei === title
                    );

                    return (
                      <div key={title} className="rounded-lg border border-sky-400/20 p-3">
                        <div className="font-semibold">{title}</div>
                        <div className="text-sm text-slate-300">
                          {group[0]?.materia}
                        </div>
                        <div className="text-sm text-sky-200">
                          {group.length} artigo(s)
                        </div>
                      </div>
                    );
                  })}

                  <p className="text-xs text-slate-400">
                    Hierarquia legislativa extraída do documento.
                    Classificação temática independente.
                  </p>
                </section>
              )}

              {/* LAW_IMPORT_REPORT_V2 */}
              {detectedImportArticles.length > 0 && (
                <section className="rounded-xl border border-sky-400/30 bg-[#0f1626] p-4 space-y-3 text-slate-100">
                  <h3 className="font-bold text-sky-200">
                    Relatório da importação
                  </h3>

                                    {/* LAW_DRAFT_STATUS_UI_V1 */}

                  {lawDraftStatus && (
                    <p className="text-sm text-sky-200">
                      {lawDraftStatus}
                    </p>
                  )}

                  <div className="ds-control-toolbar">
{/* LAW_EXPORT_DIAGNOSTIC_BUTTON_V1 */}

                  <DSButton
                    type="button"
                    onClick={() => void exportLawImportDiagnostic()}
                    className="inline-flex w-fit self-start items-center rounded-md border border-sky-400/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/20 ds-control-action"
                  >
                    Exportar diagnóstico (JSON)
                  </DSButton>
<DSButton
                    type="button"
                    disabled={
                      analyzingLawPdf ||
                      analyzingLawText ||
                      savingLawPdf ||
                      savingLaws
                    }
                    onClick={() => void discardLawImportDraft()}
                    className="inline-flex w-fit self-start items-center rounded-md border border-red-400/30 px-3 py-1.5 text-xs text-red-300 disabled:opacity-50 ds-control-action ds-control-danger"
                  >
                    Descartar prévia
                  </DSButton>
</div>


                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-lg bg-slate-800 p-3">
                      <div className="text-xs text-slate-300">
                        Artigos identificados
                      </div>
                      <div className="text-2xl font-bold">
                        {detectedImportArticles.length}
                      </div>
                    </div>

                    <div className="rounded-lg bg-slate-800 p-3">
                      <div className="text-xs text-slate-300">
                        Candidatos ao cadastro
                      </div>
                      <div className="text-2xl font-bold text-emerald-300">
                        {activeImportArticles.length}
                      </div>
                    </div>

                    <div className="rounded-lg bg-slate-800 p-3">
                      <div className="text-xs text-slate-300">
                        Revogados identificados
                      </div>
                      <div className="text-2xl font-bold text-amber-300">
                        {revokedImportArticles.length}
                      </div>
                    </div>
                  </div>

                  <div className="max-h-48 overflow-y-auto flex flex-wrap gap-2">
                    {detectedImportArticles.map((article, index) => (
                      <DS11StatusIndicator
                        key={index}
                        className={
                          isFullyRevokedArticle(article)
                            ? 'rounded-lg border border-amber-400/30 px-2 py-1 text-xs text-amber-300'
                            : 'rounded-lg border border-sky-400/20 px-2 py-1 text-xs text-sky-200'
                        }
                      >
                        {describeImportedArticle(article)}
                      </DS11StatusIndicator>
                    ))}
                  </div>

                  {revokedImportArticles.length > 0 && (
                    <div className="text-sm text-amber-300">
                      Artigos integralmente revogados serão excluídos
                      do cadastro de estudo.
                    </div>
                  )}

                  <p className="text-xs text-slate-400">
                    A contagem representa os artigos detectados.
                    Ainda não comprova a integridade da legislação.
                  </p>
                </section>
              )}

{/* LAW_INTEGRITY_UI_V1 */}

{detectedImportArticles.length > 0 && (
  <section className="rounded-xl border border-sky-400/30 bg-[#0f1626] p-4 space-y-4">

    <h3 className="font-bold text-sky-200">
      Integridade da importação
    </h3>

    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">

      {[
        ['Legislações', lawIntegrity.totalLegislations],
        ['Artigos identificados', lawIntegrity.totalArticles],
        ['Dispositivos internos', lawIntegrity.totalDevices],
        ['Dispositivos revogados', lawIntegrity.revokedDevices],
        ['Duplicidades', lawIntegrity.duplicates.length],
        ['Saltos de numeração', lawIntegrity.gaps.length]
      ].map(([label, value]) => (
        <div key={String(label)}
          className="rounded-lg bg-slate-800/60 p-3">
          <div className="text-slate-400">
            {label}
          </div>
          <div className="text-xl font-bold text-white">
            {value}
          </div>
        </div>
      ))}

    </div>

    {lawIntegrity.duplicates.length > 0 && (
      <details open className="text-sm text-red-300">
        <summary className="cursor-pointer font-semibold">
          Possíveis artigos duplicados
        </summary>
        <ul className="mt-2 space-y-1">
          {lawIntegrity.duplicates.map((item,index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      </details>
    )}

    {lawIntegrity.gaps.length > 0 && (
      <details className="text-sm text-amber-300">
        <summary className="cursor-pointer font-semibold">
          Saltos de numeração a conferir
        </summary>
        <ul className="mt-2 space-y-1">
          {lawIntegrity.gaps.map((item,index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      </details>
    )}

    {lawIntegrity.warnings.length > 0 && (
      <details className="text-sm text-amber-300">
        <summary className="cursor-pointer font-semibold">
          Avisos estruturais ({lawIntegrity.warnings.length})
        </summary>
        <ul className="mt-2 max-h-64 overflow-y-auto space-y-1">
          {lawIntegrity.warnings.map((item,index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      </details>
    )}

    <p className="text-xs text-slate-400">
      Saltos de numeração não comprovam revogação.
      A ausência de avisos não garante a extração integral.
      Confira o documento original antes de cadastrar.
    </p>

  </section>
)}

{/* LAW_METADATA_UI_V1 */}
              <div className="ds-control-form rounded-xl border border-sky-400/20 bg-[#0f1626] text-slate-100">

                <h3 className="text-xl font-bold text-sky-200">
                  Identificação da legislação
                </h3>

                <div className="ds-control-version">
                  <label className="ds-control-label">
                    Versão legislativa
                  </label>

                  {([
                    ['original', 'Redação original'],
                    ['atualizada', 'Redação atualizada'],
                    ['edital', 'Versão específica do edital'],
                  ] as const).map(([value, label]) => (
                    <label
                      key={value}
                      className="ds-control-radio"
                    >
                      <DSInput
                        type="radio"
                        name="law-version"
                        checked={lawVersion === value}
                        onChange={() => setLawVersion(value)}
                        disabled={savingLaws || savingLawPdf}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>

                <div className="ds-control-field-group">
                  <label className="ds-control-label">
                    Fonte oficial
                  </label>
                  <DSInput
                    type="text"
                    value={lawSource}
                    onChange={e => setLawSource(e.target.value)}
                    placeholder="Endereço da fonte oficial"
                    disabled={savingLaws || savingLawPdf}
                    className="ds-control-field"
                  />
                </div>

                <div className="ds-control-field-group">
                  <label className="ds-control-label">
                    Data de referência da redação
                  </label>
                  <DSInput
                    type="date"
                    value={lawReferenceDate}
                    onChange={e => setLawReferenceDate(e.target.value)}
                    disabled={savingLaws || savingLawPdf}
                    className="ds-control-field [color-scheme:dark]"
                  />
                </div>

                <p className="text-sm text-slate-300">
                  A identificação da versão não comprova a vigência.
                  Confira a redação exigida pelo edital.
                </p>

              </div>

              {lawsSubTab === 'text' ? (
                <form onSubmit={handleSaveLawArticles} className="ds-import-content space-y-5">

  <DSTextarea
    rows={12}
    value={lawRawTextTextState}
    onChange={e => setLawRawTextTextState(e.target.value)}
    disabled={analyzingLawText || savingLaws}
    placeholder="Cole aqui o texto integral da legislação..."
    className="w-full rounded-xl border border-sky-400/30 bg-[#071329] p-4 text-slate-100 text-lg leading-relaxed"
  />

  <DSButton
    type="button"
    onClick={() => void handlePreviewLawText()}
    disabled={analyzingLawText || savingLaws || !lawRawText.trim()}
    className="ds-primary disabled:opacity-50 ds-control-action"
  >
    {analyzingLawText
      ? 'Identificando artigos...'
      : 'Processar e visualizar artigos'}
  </DSButton>

  {lawTextPreview.length > 0 && (
    <section className="rounded-2xl border border-sky-400/30 bg-[#0f1626] p-5 space-y-5 text-slate-100">

      <h3 className="text-xl font-bold text-sky-200">
        Conferência dos artigos ({lawTextPreview.length})
      </h3>

      {lawTextPreview.map((article, index) => (
        <div
          key={`${article.numero_artigo}-${index}`}
 style={{ contentVisibility: "auto", containIntrinsicSize: "auto 240px" }}
          className="rounded-xl border border-sky-400/20 bg-[#131c31] p-4 space-y-3"
        >
          <h4 className="text-lg font-bold text-sky-200">
            {article.numero_artigo}
          </h4>

          {/* LAW_PREVIEW_HIERARCHY_TEXT_V2 */}
          <div className="rounded-lg border border-sky-400/20 p-3 space-y-1 text-sm">
            <div className="font-semibold text-sky-200">
              {article.materia}
            </div>
            <div className="font-semibold">
              {article.titulo_lei}
            </div>
            {(article.legislativeHierarchy ?? []).map((heading, hIndex) => (
              <div key={hIndex} className="text-slate-300">
                {heading.level} {heading.label}
                {heading.title ? ` — ${heading.title}` : ' — descrição pendente'}
              </div>
            ))}
          </div>

          <DSTextarea
            readOnly
            rows={8}
            value={article.texto_artigo}
            className="w-full rounded-xl border border-slate-700 bg-[#071329] p-4 text-lg leading-relaxed text-slate-100"
          />

          <label className="block text-sm text-slate-300">
            Tema identificado
          </label>

          <DSInput
            value={article.tema}
            disabled={savingLaws}
            onChange={e => setLawTextPreview(current =>
              current.map((item, i) =>
                i === index
                  ? { ...item, tema: e.target.value }
                  : item
              )
            )}
            className="studium-law-inline"
          />

          <label className="block text-sm text-slate-300">
            Subtema identificado
          </label>

          <DSInput
            value={article.subtema}
            disabled={savingLaws}
            onChange={e => setLawTextPreview(current =>
              current.map((item, i) =>
                i === index
                  ? { ...item, subtema: e.target.value }
                  : item
              )
            )}
            className="studium-law-inline"
          />

          {article.needsReview && (
            <p className="text-amber-300 text-sm">
              Classificação temática pendente de conferência.
            </p>
          )}
        </div>
      ))}

      <label className="flex items-start gap-3 rounded-xl border border-sky-400/30 p-4">
        <DSInput
          type="checkbox"
          checked={lawTextVerified}
          onChange={e => setLawTextVerified(e.target.checked)}
          disabled={savingLaws}
          className="mt-1"
        />
        <span>
          Conferi os textos apresentados e sua versão com a fonte oficial.
        </span>
      </label>

      <DSButton
        type="submit"
        disabled={savingLaws || analyzingLawText}
        className="inline-flex w-fit items-center rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50 ds-control-action ds-control-primary"
      >
        {savingLaws
          ? 'Salvando artigos...'
          : 'Confirmar e salvar artigos'}
      </DSButton>

    </section>
  )}

  {lawFeedback && (
    <p role="status" className="text-sm text-slate-700">
      {lawFeedback}
    </p>
  )}

</form>
              ) : (
                <div className="ds-import-content space-y-3">
                  <label className="inline-flex w-fit items-center justify-center gap-2 px-3 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer disabled:opacity-50 ds-control-action"><span>{analyzingLawPdf ? 'Carregando PDF...' : 'Selecionar PDF para upload'}</span>
                    <DSInput
                      type="file"
                      accept="application/pdf,.pdf"
                      disabled={analyzingLawPdf || savingLawPdf}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleAnalyzeLawPdf(file);
                        e.currentTarget.value = '';
                      }}
                      className="hidden"
                    />
                  </label>

                  {analyzingLawPdf && (
                    <p className="text-sm text-blue-700">
                      {lawPdfProgress || 'Carregando e analisando PDF...'}
                    </p>
                  )}

                  {lawPdfFile && (
                    <p className="text-xs text-slate-600">Arquivo selecionado: {lawPdfFile.name}</p>
                  )}

                  {lawPdfPreview.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="font-semibold text-slate-900">
                        Prévia dos dispositivos carregados
                      </h3>

                      {lawPdfPreview.map((article, index) => (
                        <div
                          key={`${article.numero_artigo}-${index}`}
 style={{ contentVisibility: "auto", containIntrinsicSize: "auto 240px" }}
                          className="rounded-lg border border-slate-200 bg-white p-3 space-y-2 st-admin-flat"
                        >
                          <div className="flex flex-wrap justify-between gap-2">
                            <strong>{describeImportedArticle(article)}</strong>
                            <span className="text-xs text-slate-500">
                              Confiança: {article.confidence}
                              {article.needsReview ? ' • Revisar' : ''}
                            </span>
                          </div>

                          {/* LAW_COMPACT_CLASSIFICATION_V3_PDF */}
<div className="rounded-lg border border-sky-400/20 bg-[#0f1626] p-3 space-y-2 text-xs text-slate-200">
  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
    <span className="font-bold text-sm text-sky-200">
      {article.titulo_lei}
    </span>
    <span className="text-slate-400">
      {article.materia}
    </span>
  </div>

  <div className="flex flex-wrap gap-x-2 gap-y-1">
    {(article.legislativeHierarchy ?? []).map((heading, hIndex) => (
      <span key={hIndex}>
        {hIndex > 0 && <span className="mr-2 text-slate-500">›</span>}
        {heading.level} {heading.label}
        {heading.title ? ` — ${heading.title}` : ''}
      </span>
    ))}
  </div>

  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                            <label className="space-y-1">
                              <span className="text-sm">Tema jurídico</span>
                              <DSInput
                                value={article.tema}
                                disabled={savingLawPdf}
                                onChange={e => setLawPdfPreview(current =>
                                  current.map((item, i) =>
                                    i === index
                                      ? { ...item, tema: e.target.value }
                                      : item
                                  )
                                )}
                                className="studium-law-inline"
                              />
                            </label>

                            <label className="space-y-1">
                              <span className="text-sm">Subtema jurídico</span>
                              <DSInput
                                value={article.subtema}
                                disabled={savingLawPdf}
                                onChange={e => setLawPdfPreview(current =>
                                  current.map((item, i) =>
                                    i === index
                                      ? { ...item, subtema: e.target.value }
                                      : item
                                  )
                                )}
                                className="studium-law-inline"
                              />
                            </label>
                          </div>
</div>

<DSTextarea
                            readOnly
                            rows={5}
                            value={article.texto_artigo}
                            className="w-full rounded border border-slate-200 bg-slate-50 p-2 text-xs text-slate-800"
                          />
                        </div>
                      ))}

                      <label className="flex items-start gap-3 rounded-xl border border-sky-400/30 bg-[#0f1626] p-4 text-slate-100">
  <DSInput
    type="checkbox"
    checked={lawVerified}
    onChange={e => setLawVerified(e.target.checked)}
    disabled={savingLawPdf || analyzingLawPdf}
    className="mt-1"
  />
  <span>
    Conferi os textos apresentados e sua versão com a fonte oficial.
  </span>
</label>

<DSButton
                        type="button"
                        onClick={() => void handleSaveLawPdfArticles()}
                        disabled={savingLawPdf || analyzingLawPdf}
                        className="px-4 py-2 rounded-lg bg-slate-900 text-white font-medium disabled:opacity-50 cursor-pointer ds-control-action ds-control-primary"
                      >
                        {savingLawPdf ? 'Salvando...' : 'Confirmar e salvar artigos'}
                      </DSButton>
                    </div>
                  )}

                  {lawFeedback && <p className="text-sm text-slate-700">{lawFeedback}</p>}
                </div>
              )}
            </div>

                      </div>
        )}

        {tab === 'laws' && lawCenterTab === 'library' && (
  <DS9Panel className="ds-page ds-panel space-y-5">

    <LawLibraryPanel
      laws={visibleExistingLaws}
      questions={allDisplayedQuestions}
      onDelete={handleDeleteLawItem}
    />

    {lawFeedback && (
      <p role="status" className="text-sky-200">
        {lawFeedback}
      </p>
    )}

    <details className="rounded-xl border border-rose-400/20 p-4">
      <summary className="cursor-pointer text-rose-300">
        Gerenciamento de exclusão coletiva
      </summary>

      <p className="mt-3 text-sm text-slate-300">
        A exclusão coletiva permanece desativada por segurança.
      </p>

      <DSButton
        type="button"
        disabled
        onClick={() => void handleDeleteAllLaws()}
        className="mt-3 ds-control-action ds-control-danger opacity-40"
      >
        {deletingAllLaws ? 'Excluindo...' : 'Excluir todos'}
      </DSButton>
    </details>

  </DS9Panel>
)}

        {tab === 'laws' && lawCenterTab === 'links' && (
  <LegalLinksPanel
    questions={allDisplayedQuestions}
    laws={visibleExistingLaws}
    preferences={lawPreferences}
  />
)}

        {tab === 'reports' && (
          <div className="space-y-2 text-sm">
            {reports.length === 0 ? (
              <p className="text-slate-500">Nenhum reporte pendente.</p>
            ) : (
              reports.slice(0, 20).map((rep) => (
                <div key={rep.id} className="py-2 border-b border-slate-100 flex justify-between gap-3">
                  <span className="text-slate-800">{rep.comment || rep.reason}</span>
                  <span className="text-xs font-semibold text-slate-600 shrink-0">{rep.status}</span>
                </div>
              ))
            )}
          </div>
        )}
        {pendingReviewQuestion && (
          <div className="adm12a-review-overlay">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="pending-review-title"
              className="adm12a-review-dialog space-y-4"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 id="pending-review-title" className="text-lg font-bold text-slate-900">
                    Revisar gabarito
                  </h2>
                  <p className="text-sm text-slate-600">
                    Analise com a LEX ou confirme o gabarito manualmente.
                  </p>
                </div>
                <DSButton
                  type="button"
                  onClick={() => setPendingReviewQuestion(null)}
                  disabled={pendingReviewSaving}
                  className="rounded px-2 py-1 text-slate-500 hover:bg-slate-100"
                >
                  Fechar
                </DSButton>
              </div>

              <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-800 whitespace-pre-wrap">
                {String((pendingReviewQuestion as any).statement ?? pendingReviewQuestion.prompt ?? pendingReviewQuestion.full_text ?? 'Enunciado não disponível.')}
              </div>

              <div className="space-y-2">
                {((Array.isArray(pendingReviewQuestion.payload?.options)
                  ? pendingReviewQuestion.payload.options
                  : (pendingReviewQuestion as any).options ?? []) as string[]).map((option, index) => (
                  <div key={index} className="rounded border border-slate-200 p-3 text-sm text-slate-700">
                    <strong>{String.fromCharCode(65 + index)}.</strong> {option}
                  </div>
                ))}
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Gabarito informado (opcional)
                </label>
                <DSInput
                  type="text"
                  value={pendingReviewAnswer}
                  onChange={(event) => setPendingReviewAnswer(event.target.value.toUpperCase())}
                  placeholder="A, B, C, D ou E. Deixe vazio para usar a resposta da LEX."
                  maxLength={1}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {pendingReviewFeedback && (
                <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                  {pendingReviewFeedback}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2">
                <DSButton
                  type="button"
                  onClick={() => setPendingReviewQuestion(null)}
                  disabled={pendingReviewSaving}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancelar
                </DSButton>
                <DSButton
                  type="button"
                  onClick={() => void handleManualPendingConfirmation()}
                  disabled={
                    pendingReviewSaving ||
                    !/^[A-E]$/i.test(pendingReviewAnswer.trim())
                  }
                  className="ds-control-action"
                >
                  Confirmar manualmente
                </DSButton>
                <DSButton
                  type="button"
                  onClick={handleConfirmPendingQuestion}
                  disabled={pendingReviewSaving}
                  className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {pendingReviewSaving ? 'Analisando...' : 'Analisar com LEX e confirmar'}
                </DSButton>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

















