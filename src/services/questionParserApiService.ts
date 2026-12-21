import { trackedBackendAiFetch } from './apiUsageService';
export interface ParsedQuestionResult {
  statement: string;
  options: string[];
  correctLetter: string;
  correctIndex: number;
  answerConfirmed: boolean;
  answerSource: 'pdf' | 'ai' | 'pending';
  answerReason: string;
  subject: string;
  articleAndTheme: string;
  bancaAndYear: string;
  explanation: string;
}

interface ParseQuestionInput {
  rawText: string;
  availableSubjects: string[];
  existingGabaritoHint?: string;
}

const SYSTEM_PROMPT = `Você é um parser especializado em questões de concursos jurídicos, especialmente VUNESP e tribunais.

Analise integralmente o enunciado e todas as alternativas.
Identifique matéria, tema, artigo e banca quando houver elementos suficientes.

GABARITO:
1. Se o texto apresentar gabarito expresso, identifique a letra e indique answerSource="pdf".
2. Se não houver gabarito expresso, resolva a questão com rigor jurídico.
3. Só marque answerConfirmed=true quando existir exatamente uma alternativa juridicamente correta e houver fundamentação suficiente.
4. Se houver dúvida, ambiguidade, falta de informação ou divergência relevante, use answerConfirmed=false, correctLetter="" e answerSource="pending".
5. Nunca escolha A por padrão. Nunca invente gabarito.
6. Se o gabarito expresso no texto divergir da sua análise, informe a divergência em answerReason e não confirme a resposta.
7. A explicação deve apresentar a fundamentação jurídica e comentar as alternativas.

Retorne exclusivamente JSON válido, sem Markdown, neste formato:
{
  "statement": "enunciado sem alternativas e sem gabarito",
  "options": ["alternativa A", "alternativa B"],
  "correctLetter": "",
  "answerConfirmed": false,
  "answerReason": "fundamentação ou motivo da pendência",
  "subject": "matéria",
  "articleAndTheme": "artigo e tema identificados",
  "bancaAndYear": "banca e ano ou vazio",
  "explanation": "fundamentação e comentário das alternativas"
}`;

function normalizeParsedPayload(
  raw: Record<string, unknown>,
  availableSubjects: string[],
  gabaritoHint?: string
): ParsedQuestionResult {
  const statement = String(raw.statement ?? '').trim();
  const rawOptions = Array.isArray(raw.options) ? raw.options : [];
  const options = rawOptions
    .map((opt) =>
      String(opt ?? '')
        .replace(/^\s*(?:\([a-eA-E]\)|[a-eA-E][).\-:])\s*/, '')
        .trim()
    )
    .filter(Boolean);

  const pdfLetter = String(gabaritoHint ?? '')
    .trim()
    .toUpperCase()
    .match(/^[A-E]$/)?.[0] ?? '';

  const modelLetter = String(raw.correctLetter ?? '')
    .trim()
    .toUpperCase()
    .match(/^[A-E]$/)?.[0] ?? '';

  const modelConfirmed = raw.answerConfirmed === true;
  const explanation = String(raw.explanation ?? '').trim();
  let answerReason = String(raw.answerReason ?? '').trim();

  let correctLetter = '';
  let correctIndex = -1;
  let answerConfirmed = false;
  let answerSource: 'pdf' | 'ai' | 'pending' = 'pending';

  const pdfIndex = pdfLetter ? pdfLetter.charCodeAt(0) - 65 : -1;
  const modelIndex = modelLetter ? modelLetter.charCodeAt(0) - 65 : -1;

  if (pdfLetter && pdfIndex < options.length) {
    if (
      modelConfirmed &&
      modelLetter &&
      modelIndex !== pdfIndex
    ) {
      answerReason = 'Divergência entre o gabarito do PDF e a análise da IA.';
    } else {
      correctLetter = pdfLetter;
      correctIndex = pdfIndex;
      answerConfirmed = true;
      answerSource = 'pdf';
    }
  } else if (
    !pdfLetter &&
    modelConfirmed &&
    modelLetter &&
    modelIndex < options.length &&
    explanation.length >= 30 &&
    answerReason.length >= 10
  ) {
    correctLetter = modelLetter;
    correctIndex = modelIndex;
    answerConfirmed = true;
    answerSource = 'ai';
  }

  const rawSubject = String(raw.subject ?? '').trim();
  const matchedSubject =
    availableSubjects.find((s) => s.toLowerCase() === rawSubject.toLowerCase()) ??
    availableSubjects.find((s) => rawSubject.toLowerCase().includes(s.toLowerCase())) ??
    rawSubject;

  return {
    statement,
    options,
    correctLetter,
    correctIndex,
    answerConfirmed,
    answerSource,
    answerReason: answerConfirmed
      ? answerReason || (answerSource === 'pdf' ? 'Gabarito extraído do documento.' : 'Resposta confirmada pela análise da IA.')
      : answerReason || 'A resposta não foi confirmada com segurança.',
    subject: matchedSubject,
    articleAndTheme: String(raw.articleAndTheme ?? '').trim(),
    bancaAndYear: String(raw.bancaAndYear ?? '').trim(),
    explanation,
  };
}

function extractJsonObject(content: string): Record<string, unknown> {
  const cleaned = content
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('Resposta da IA não veio em formato JSON válido.');
  }
}

async function parseWithGroq(input: ParseQuestionInput): Promise<ParsedQuestionResult> {
  const userPrompt = `Matérias disponíveis: ${input.availableSubjects.join(', ') || 'Não informadas'}
Dica de gabarito: ${input.existingGabaritoHint || 'Nenhuma'}

Questão completa:
${input.rawText}`;  const response = await trackedBackendAiFetch('Interpretacao de questoes', 'https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', 
    },
    body: JSON.stringify({
      model: 'qwen/qwen3.8-27b',
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Groq HTTP ${response.status}: ${errText}`); }  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }>; }; const content = data.choices?.[0]?.message?.content; if (!content) { throw new Error('Groq retornou resposta vazia.'); }  return normalizeParsedPayload( extractJsonObject(content), input.availableSubjects, input.existingGabaritoHint ); }  async function parseWithGemini(input: ParseQuestionInput): Promise<ParsedQuestionResult> { const userPrompt = `${SYSTEM_PROMPT}

Matérias disponíveis: ${input.availableSubjects.join(', ') || 'Não informadas'}
Dica de gabarito: ${input.existingGabaritoHint || 'Nenhuma'}

Questão completa:
${input.rawText}`;

  const response = await trackedBackendAiFetch('Interpretacao de questoes', `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    }
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Gemini HTTP ${response.status}:${errText}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const content = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!content) {
    throw new Error('Gemini retornou resposta vazia.');
  }

  return normalizeParsedPayload(
    extractJsonObject(content),
    input.availableSubjects,
    input.existingGabaritoHint
  );
}

export function hasGeminiQuestionParserKey(): boolean {
  const groqKey = 'backend';
  const geminiKey = 'backend';
  return Boolean(groqKey || geminiKey);
}

export async function parseQuestionWithGeminiApi(
  input: ParseQuestionInput
): Promise<ParsedQuestionResult> {
  const groqKey = 'backend';
  const geminiKey = 'backend';

  const errors: string[] = [];

  if (groqKey) {
    try {
      return await parseWithGroq(input);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  if (geminiKey) {
    try {
      return await parseWithGemini(input);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  throw new Error(errors.join(' | ') || 'Nenhuma chave de API configurada.');
}




