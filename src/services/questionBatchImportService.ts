import { trackedBackendAiFetch } from './apiUsageService';
import type { LexStoredAnalysis, LegalQuestionClassification } from '../types';
export type LawReferenceItem = Record<string, any>;

import * as pdfjsLib from 'pdfjs-dist';
import mammoth from 'mammoth';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
'pdfjs-dist/build/pdf.worker.min.mjs',
import.meta.url
).toString();

import type {
  QuestionVisualAsset,
  QuestionImportIntegrity,
} from '../types';

export interface ParsedBatchQuestion {
  generatedOrigin?: {referenceBoard:string;generatedAt:string;batchId:string};
  // BATCH_VISUAL_LINKING_V1
  sourceDocumentId?: string;
  sourcePageNumbers?: number[];
  visualAssets?: QuestionVisualAsset[];
  supportText?: string;
  supportTextId?: string;
  importIntegrity?: QuestionImportIntegrity;
  // PDF_VISUAL_DETECTION_V1
  visualReviewRequired?: boolean;
  visualReviewReasons?: string[];
  missingVisualOptionLetters?: string[];
  // QUESTION_ORIGINAL_NUMBER_V1
  originalQuestionNumber?: number;
  // BATCH_METADATA_V1
  bancaAndYear?: string;
  originalAnswerIndex?: number;
statement: string;
options: string[];
correctIndex: number;
answerConfirmed?: boolean;
answerSource?: 'pdf' | 'ai' | 'manual' | 'pending';
answerReason?: string;
  lexAnalysis?: LexStoredAnalysis;
  legalClassification?: LegalQuestionClassification;
explanation: string;
article: string;
subtheme: string;
subjectId: string;
subjectName: string;
}

// PDF_COLUMN_READER_V1
async function extractTextFromPdf(file: File): Promise<string> {
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjsLib.getDocument({ data });
  const pages: string[] = [];

  type Fragment = {
    text: string;
    x: number;
    y: number;
    width: number;
  };

  function makeLines(parts: Fragment[]): string[] {
    const rows: Fragment[][] = [];

    for (const part of [...parts].sort((a, b) => b.y - a.y || a.x - b.x)) {
      const row = rows.find(r => Math.abs(r[0].y - part.y) <= 3);
      if (row) row.push(part);
      else rows.push([part]);
    }

    return rows.map(row =>
      row.sort((a, b) => a.x - b.x)
        .map(part => part.text)
        .join(' ')
        .trim()
    ).filter(Boolean);
  }

  try {
    const pdf = await task.promise;

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const parts: Fragment[] = [];

      for (const item of content.items) {
        if (!('str' in item) || !item.str.trim()) continue;

        const point = viewport.convertToViewportPoint(
          item.transform[4], item.transform[5]
        );

        // PDF_MARGIN_CLEANUP_V1
const fragmentText = item.str.trim();

if (/^pcimarkpci\b/i.test(fragmentText)) continue;

if (/^(?:www\.)?pciconcursos\.com\.br$/i.test(fragmentText)) continue;

const inFooter = point[1] > viewport.height * 0.93;

if (inFooter && (
  /^confidencial at/i.test(fragmentText) ||
  /^TJSP\d+\/\d+/i.test(fragmentText) ||
  /^\d{1,3}$/.test(fragmentText)
)) continue;

parts.push({
          text: item.str.normalize('NFC').replace(/\u00AD/g, '').replace(/\u00A0/g, ' '),
          x: point[0],
          y: viewport.height - point[1],
          width: Math.abs(item.width),
        });
      }

      const middle = viewport.width / 2;
      const left = parts.filter(t => t.x + t.width <= middle);
      const right = parts.filter(t => t.x >= middle);
      const crossing = parts.filter(t => t.x < middle && t.x + t.width > middle);

      const twoColumns =
        makeLines(left).length >= 8 &&
        makeLines(right).length >= 8 &&
        left.length >= parts.length * 0.25 &&
        right.length >= parts.length * 0.25 &&
        crossing.length <= parts.length * 0.08;

      let lines: string[];

      if (twoColumns) {
        lines = [];
        let remaining = [...left, ...right];

        for (const band of crossing.sort((a, b) => b.y - a.y)) {
          const above = remaining.filter(t => t.y > band.y + 3);
          lines.push(
            ...makeLines(above.filter(t => t.x < middle)),
            ...makeLines(above.filter(t => t.x >= middle))
          );
          remaining = remaining.filter(t => t.y <= band.y + 3);
          lines.push(band.text);
        }

        lines.push(
          ...makeLines(remaining.filter(t => t.x < middle)),
          ...makeLines(remaining.filter(t => t.x >= middle))
        );
      } else {
        lines = makeLines(parts);
      }

      pages.push(lines.join('\n'));
      page.cleanup();
    }

    return pages.join('\n\n');
  } finally {
    await task.destroy();
  }
}

async function extractTextFromDocx(file: File): Promise<string> {
const arrayBuffer = await file.arrayBuffer();
const result = await mammoth.extractRawText({ arrayBuffer });
return String(result.value || '').trim();
}

export async function extractQuestionFileText(file: File): Promise<string> {
const lower = file.name.toLowerCase();
if (lower.endsWith('.pdf')) {
return extractTextFromPdf(file);
}
if (lower.endsWith('.docx')) {
return extractTextFromDocx(file);
}
return (await file.text()).trim();
}

function inferMetadata(
text: string,
subjectsList: Array<{ id: string; name: string }>
): { article: string; subtheme: string; subjectId: string; subjectName: string } {
const artMatches = Array.from(
text.matchAll(
  /\b(?:art\.?|artigo)\s*\d+[º°a-zA-Z]*(?:\s*,\s*(?:§+\s*\d+[º°]?|parágrafo\s+único|inciso\s+[ivxlcdm]+))?/gi
)
).map((m) =>
m[0]
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/^(?:artigo|art\.?)\b/i, 'Art.')
);
const article = Array.from(new Set(artMatches)).slice(0, 4).join(' | ');

const lower = text.toLowerCase();
let inferredSubjectName = '';
let subtheme = 'Tema Geral';

if (/corregedoria|nscgj|tjsp|serventia|escrevente|escrivão/.test(lower)) {
inferredSubjectName = 'Normas da Corregedoria';
subtheme = 'Serventias e Ofícios de Justiça';
} else if (/constitui|cf\/88|direitos fundamentais|habeas corpus|mandado de segurança/.test(lower)) {
inferredSubjectName = 'Direito Constitucional';
subtheme = 'Direitos e Garantias Fundamentais';
} else if (/código penal|reclusão|detenção|homicídio|furto|estelionato|crime/.test(lower)) {
inferredSubjectName = 'Direito Penal';
subtheme = 'Crimes e Penas';
} else if (/processo penal|cpp|inquérito policial|prisão preventiva|flagrante/.test(lower)) {
inferredSubjectName = 'Direito Processual Penal';
subtheme = 'Procedimentos e Prisões';
} else if (/processo civil|cpc|petição inicial|contestação|recurso|tutela/.test(lower)) {
inferredSubjectName = 'Direito Processual Civil';
subtheme = 'Processo e Procedimento';
} else if (/estatuto|ética|oab|infração disciplinar/.test(lower)) {
inferredSubjectName = 'Estatuto e Ética';
subtheme = 'Ética e Disciplina';
}

const matched = inferredSubjectName
? subjectsList.find((s) => s.name.toLowerCase().includes(inferredSubjectName.toLowerCase()))
: undefined;

return {
article,
subtheme,
subjectId: matched ? matched.id : '',
subjectName: matched ? matched.name : inferredSubjectName,
};
}

function parseSingleBlock(
block: string,
subjectsList: Array<{ id: string; name: string }>
): ParsedBatchQuestion | null {
const lines = block
.split('\n')
.map((l) => l.trim())
.filter(Boolean);

const numberMatch = lines[0]?.match(
  /^(?:quest[ãa]o\s+)?(\d{1,3})(?:[.)\-]|\s|$)/i
);

const originalQuestionNumber = numberMatch
  ? Number(numberMatch[1])
  : undefined;

const statementLines: string[] = [];
const options: string[] = [];
const explanationLines: string[] = [];
let correctIndex = -1;
let inExplanation = false;

for (const line of lines) {
const gabaritoMatch = line.match(/^(?:gabarito|resposta|correta)\s*[:\-]\s*([a-eA-E])/i);
if (gabaritoMatch) {
  const idx = gabaritoMatch[1].toUpperCase().charCodeAt(0) - 65;
  if (idx >= 0 && idx <= 4) correctIndex = idx;
  inExplanation = true;
  continue;
}

if (/^(?:comentário|justificativa|fundamentação)\s*[:\-]/i.test(line)) {
  inExplanation = true;
  explanationLines.push(line.replace(/^(?:comentário|justificativa|fundamentação)\s*[:\-]\s*/i, ''));
  continue;
}

if (inExplanation) {
  explanationLines.push(line);
  continue;
}

const optMatch = line.match(/^\s*(?:\(([a-eA-E])\)|([a-eA-E])[).\-])(?:\s+(.*))?$/);
if (optMatch) {
  // PDF_OPTION_SEQUENCE_V1
  const letter = (optMatch[1] || optMatch[2]).toUpperCase();
  const expectedLetter = String.fromCharCode(65 + options.length);

  if (letter !== expectedLetter) return null;

  const cleanOpt = (optMatch[3] ?? '').replace(/\s*\(correta\)\s*$/i, '').trim();
  if (/\(correta\)\s*$/i.test(optMatch[3] ?? '')) {
    correctIndex = options.length;
  }
  options.push(cleanOpt);
} else if (options.length === 0) {
  statementLines.push(line.replace(/^(?:quest[ãa]o\s*\d+|\d{1,3}[\).\-])\s*/i, ''));
} else {
  options[options.length - 1] = `${options[options.length - 1]} ${line}`;
}
}

const statement = statementLines.join(' ').trim();

const missingVisualOptionLetters = options
  .map((option, index) =>
    !option.trim() ? String.fromCharCode(65 + index) : ''
  )
  .filter(Boolean);

const visualReviewReasons: string[] = [];

if (missingVisualOptionLetters.length > 0) {
  visualReviewReasons.push(
    'Alternativas sem texto: ' +
    missingVisualOptionLetters.join(', ')
  );
}

if (/\b(?:gr[aá]fico|figura|imagem|diagrama|f[oó]rmula|tabela|ilustra[cç][aã]o|express[aã]o matem[aá]tica)\b/i.test(statement)) {
  visualReviewReasons.push(
    'Possivel referencia a elemento visual no enunciado.'
  );
}

// VISUAL_LEX_V2: conservative heuristics, not proof of missing content.
if (/\b(?:equa[cç][aã]o|inequa[cç][aã]o|raiz quadrada|fra[cç][aã]o|express[aã]o alg[eé]brica)\b/i.test(statement) || /[\uFFFD□√∑∫]/.test([statement, ...options].join(' '))) {
  visualReviewReasons.push('Possivel formula ou simbolo com extracao incompleta.');
}
if (options.some(option => /(?:[=+×÷^]|\b(?:sobre|igual a))\s*$/i.test(option.trim()))) {
  visualReviewReasons.push('Possivel alternativa com expressao interrompida.');
}
const visualReviewRequired = visualReviewReasons.length > 0;
// QUESTION_STRUCTURE_VALIDATION_V1
  if (!statement || statement.length < 12) return null;

  if (
    options.length < 2 ||
    options.length > 5
    
  ) {
    return null;
  }

  if (
    new Set(
      options.filter(option => option.trim()).map(option =>
        option.trim().replace(/\s+/g, ' ').toLowerCase()
      )
    ).size !== options.filter(option => option.trim()).length
  ) {
    return null;
  }

const meta = inferMetadata(`${statement}\n${options.join('\n')}\n${explanationLines.join(' ')}`, subjectsList);

return {
statement,
options,
originalQuestionNumber,
visualReviewRequired,
visualReviewReasons,
missingVisualOptionLetters,
correctIndex: correctIndex >= 0 && correctIndex < options.length ? correctIndex : -1,
explanation: explanationLines.join(' ').trim(),
article: meta.article,
subtheme: meta.subtheme,
subjectId: meta.subjectId,
subjectName: meta.subjectName,
};
}

export function splitAndParseQuestionsBatch(
rawText: string,
subjectsList: Array<{ id: string; name: string }>
): ParsedBatchQuestion[] {
// PDF_CLEANUP_V1
const normalized = String(rawText || '')
  .normalize('NFC')
  .replace(/\r\n?/g, '\n')
  .replace(/\uFEFF/g, '')
  .replace(/\u00AD/g, '')
  .replace(/\u00A0/g, ' ')
  .replace(/^[ \t]*pcimarkpci[ \t]*[A-Za-z0-9+/=]*[ \t]*$/gim, '')
  .trim();
if (!normalized) return [];

const blocks = normalized
.split(/\n(?=(?:quest[ãa]o\s*\d+|\d{1,3}[\).\-]\s+))/i)
.map((b) => b.trim())
.filter(Boolean);

const parsed: ParsedBatchQuestion[] = [];
for (const block of blocks) {
const item = parseSingleBlock(block, subjectsList);
if (item) parsed.push(item);
}

if (parsed.length === 0) {
const single = parseSingleBlock(normalized, subjectsList);
if (single) parsed.push(single);
}

return parsed;
}


const EXTERNAL_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];

function parseJsonLoose(raw: string): Record<string, unknown> | null {
const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
const start = cleaned.indexOf('{');
const end = cleaned.lastIndexOf('}');
if (start < 0 || end <= start) return null;
try {
return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
} catch {
return null;
}
}

export async function confirmMetadataExternal(params: {
text: string;
subjectHint?: string;
subjectsList: Array<{ id: string; name: string }>;
existingLaws?: LawReferenceItem[];
}): Promise<{ article: string; subtheme: string; subjectId: string; subjectName: string }> {
const local = inferMetadata(`${params.subjectHint || ''}\n${params.text}`, params.subjectsList);

const apiKey = 'backend' as string | undefined;
if (!apiKey) return local;

const subjectNames = params.subjectsList.map((s) => s.name).filter(Boolean);
const prompt = [
'Você é um assistente jurídico de identificação de assunto, tema/subtema e dispositivos legais.',
'Com base no assunto e no texto fornecidos, confirme ou refine apenas o que estiver sustentado pelo conteúdo.',
'Não invente leis, artigos ou temas inexistentes.',
subjectNames.length ? `Matérias disponíveis: ${subjectNames.join(', ')}` : '',
params.subjectHint ? `Assunto informado: ${params.subjectHint}` : '',
'Retorne exclusivamente JSON neste formato:',
'{"subjectName":"","subtheme":"","article":""}',
'Texto:',
params.text.slice(0, 2500),
]
.filter(Boolean)
.join('\n\n');

for (const modelName of EXTERNAL_MODELS) {
try {
  const url =
    'https://generativelanguage.googleapis.com/v1beta/models/' +
    modelName +
    ':generateContent';

  const resp = await trackedBackendAiFetch('Importacao em lote', url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0 },
    }),
  });

  if (!resp.ok) continue;
  const data = await resp.json();
  const out =
    data?.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text ?? '')
      .join('') || '';
  const parsed = parseJsonLoose(out);
  if (!parsed) continue;

  const extSubjName = typeof parsed.subjectName === 'string' ? parsed.subjectName.trim() : '';
  const extSubtheme = typeof parsed.subtheme === 'string' ? parsed.subtheme.trim() : '';
  const extArticle = typeof parsed.article === 'string' ? parsed.article.trim() : '';

  const matchedSubj = extSubjName
    ? params.subjectsList.find((s) => s.name.toLowerCase().includes(extSubjName.toLowerCase()))
    : undefined;

  return {
    article: extArticle || local.article,
    subtheme: extSubtheme || local.subtheme,
    subjectId: matchedSubj ? matchedSubj.id : local.subjectId,
    subjectName: matchedSubj ? matchedSubj.name : extSubjName || local.subjectName,
  };
} catch {
  // Continua para o próximo modelo ou fallback local
}
}

return local;
}


