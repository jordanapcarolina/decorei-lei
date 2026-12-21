import { readClockTotals } from '../../services/clockTotals';
import { SectionBox as DS9SectionBox } from "../../components/ui/designSystem";
import { Button as DSButton, Input as DSInput, Select as DSSelect, Textarea as DSTextarea } from "../../components/ui/designSystem";
import { PageTitle, SectionTitle } from '../../components/ui/designSystem';
import { uiConfirm } from '../../components/ui/dialogs';
import { analyzeEdictWithAI, extractProgram } from '../../services/edictAIService';
// EDT36A4D_AI_V1

import { useEdictRemoteState } from '../../services/edictRemoteStateService';
import { supabase as planningClient } from '../../services/supabaseClient';
import type {
  Question,
  QuestionProgress,
  AttemptLogItem,
  LawArticleItem
} from '../../types';
import { useMemo } from 'react';
// EDT_ACADEMIC_V1
// EDT_HIERARCHY_V2
// EDT_REMOTE_V1
import { useState, useEffect, useRef } from 'react';
import {
  listEdicts,
  loadEdict,
  saveRemoteEdict,
  type RemoteEdictSummary
} from '../../services/edictPersistenceService';
import { extractEdictPdfText } from '../../services/edictPdfImportService';

 // EDT_PLANNING_TAB_V1
type Stage = 'import' | 'preview' | 'tracking' | 'planning';
type Activity = 'theory' | 'questions' | 'review' | 'law';

interface Topic {
  id: string;
  subject: string;
  title: string;
  done: boolean;
  parentId?: string;
  activities?: Partial<Record<Activity, boolean>>;
}

interface Edict {
  remoteId?: string;
  remoteRevision?: number;
  institution?: string;
  examBoard?: string;
  positionName?: string;
  examDate?: string;
  publicationDate?: string;
  sourceUrl?: string;
  name: string;
  source: string;
  raw: string;
  topics: Topic[];
}

const empty: Edict = {
  name: '',
  source: '',
  raw: '',
  topics: []
};

const activities: { key: Activity; label: string }[] = [
  { key: 'theory', label: 'Teoria' },
  { key: 'questions', label: 'Questões' },
  { key: 'review', label: 'Revisão' },
  { key: 'law', label: 'Lei Seca' }
];

const subjects = [
  'Direito Constitucional',
  'Direito Administrativo',
  'Direito Civil',
  'Direito Processual Civil',
  'Direito Penal',
  'Direito Processual Penal',
  'Direito Tributário',
  'Direito Empresarial',
  'Direito do Trabalho',
  'Direito Processual do Trabalho',
  'Direito Eleitoral',
  'Direito Ambiental',
  'Direitos Humanos',
  'Direito Previdenciário',
  'Direito Financeiro',
  'Legislação Especial',
  'Língua Portuguesa',
  'Português',
  'Raciocínio Lógico',
  'Matemática',
  'Informática',
  'Atualidades',
  'Administração Pública',
  'Administração Geral',
  'Contabilidade Geral',
  'Contabilidade Pública',
  'Ética Profissional',
  'Ética no Serviço Público'
];

function normalize(value: string) {
  return value.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/\s+/g, ' ')
    .trim();
}

function identity(topic: Topic) {
  return JSON.stringify([
    normalize(topic.subject),
    normalize(topic.title)
  ]);
}

function readSaved(key: string): Edict {
  const raw = localStorage.getItem(key);
  if (!raw) return empty;

  const value = JSON.parse(raw) as Edict;

  if (
    typeof value.name !== 'string' ||
    typeof value.source !== 'string' ||
    typeof value.raw !== 'string' ||
    !Array.isArray(value.topics) ||
    !value.topics.every(t =>
      t &&
      typeof t.id === 'string' &&
      typeof t.subject === 'string' &&
      typeof t.title === 'string' &&
      typeof t.done === 'boolean'
    )
  ) throw new Error('Dados locais inválidos.');

  if (new Set(value.topics.map(t => t.id)).size !== value.topics.length) {
    throw new Error('Identificadores duplicados.');
  }

  return value;
}

function percent(done: number, total: number) {
  return total ? Math.round(done * 100 / total) : 0;
}

function Progress({ value }: { value: number }) {
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-slate-700/60"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      aria-label="Conclusão"
    >
      <div
        className="h-full rounded-full bg-sky-500 transition-all"
        style={{ width: `${value}%` }}
      />
    </div>
  );
}

// EDT36A4B_PARSER_V2
function parseTopics(raw: string): Topic[] {

  const keyOf = (value: string) =>
    value.normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  const lines = raw
    .replace(/\u00a0/g, ' ')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);

  const sectionStarts = lines.flatMap((line, index) =>
    /^(?:anexo\s+[ivxlcdm\d]+\s*[-:|]?\s*)?(?:conteudo[s]?\s+programatico[s]?|programa\s+das\s+provas)\s*[:.]?$/
      .test(keyOf(line))
      ? [index]
      : []
  );

  if (sectionStarts.length > 1) {
    throw new Error(
      'Multiplas secoes programaticas. ' +
      'Selecione somente o conteudo do cargo desejado.'
    );
  }

  let content = lines;

  if (sectionStarts.length === 1) {

    const start = sectionStarts[0] + 1;

    const end = lines.findIndex((line, index) =>
      index > start &&
      /^anexo\s+[ivxlcdm\d]+(?:\s*[-:|].*)?$/
        .test(keyOf(line))
    );

    content = lines.slice(
      start,
      end < 0 ? undefined : end
    );

  } else if (lines.length > 350) {

    throw new Error(
      'Secao programatica nao localizada. ' +
      'Cole somente o conteudo programatico.'
    );
  }

  const catalog = Array.from(new Set([
    ...subjects,
    'L\u00edngua Portuguesa',
    'Direito Penal',
    'Direito Processual Penal',
    'Direito Processual Civil',
    'Direito Constitucional',
    'Direito Administrativo',
    'Legisla\u00e7\u00e3o Interna',
    'Atualidades',
    'Matem\u00e1tica',
    'Inform\u00e1tica',
    'Racioc\u00ednio L\u00f3gico'
  ]));

  const subjectMap = new Map(
    catalog.map(name => [keyOf(name), name])
  );

  const result: Topic[] = [];
  const numbered = new Map<string, string>();
  const seen = new Set<string>();

  let subject = '';
  let current: Topic | undefined;

  function selectSubject(name: string) {
    subject = name;
    current = undefined;
    numbered.clear();
  }

  function addTopic(title: string, number?: string) {

    if (!subject || !title.trim()) return;

    const parentNumber = number?.includes('.')
      ? number.split('.').slice(0, -1).join('.')
      : undefined;

    const topic: Topic = {
      id: crypto.randomUUID(),
      subject,
      title: title.trim(),
      done: false,
      parentId: parentNumber
        ? numbered.get(parentNumber)
        : undefined
    };

    result.push(topic);
    current = topic;

    if (number) {
      numbered.set(number, topic.id);
    }
  }

  for (const original of content) {

    const line = original.replace(/\s+/g, ' ').trim();
    const key = keyOf(line);

    if (!key) continue;

    if (/^\d{1,4}$/.test(key)) continue;

    if (/^poder judiciario$/.test(key)) continue;

    if (/^tribunal de justica do estado de /.test(key)) {
      continue;
    }

    if (/^<?https?:\/\//i.test(line)) continue;

    if (/^disponivel em\s*:/.test(key)) continue;

    if (/^\d+\s+quest(?:oes|ao)\s*[:.]?$/.test(key)) {
      continue;
    }

    const block =
      /^bloco\s+[ivxlcdm\d]+\s*[:|\-\u2013]\s*(.+)$/i
        .exec(line);

    if (block) {

      subject = '';
      current = undefined;
      numbered.clear();

      const name = subjectMap.get(
        keyOf(block[1])
      );

      if (name) selectSubject(name);

      continue;
    }

    const explicit =
      /^(?:mat\u00e9ria|materia|disciplina)\s*:\s*(.+)$/i
        .exec(line);

    if (explicit) {
      selectSubject(explicit[1].trim());
      continue;
    }

    const item =
      /^(\d+(?:\.\d+)*)(?:[.)])\s+(.+)$/.exec(line);

    const body = item ? item[2] : line;
    const colon = body.indexOf(':');

    const heading = (
      colon >= 0 ? body.slice(0, colon) : body
    ).replace(/[.]$/, '').trim();

    const recognized = subjectMap.get(
      keyOf(heading)
    );

    if (recognized) {

      selectSubject(recognized);

      if (colon >= 0) {

        const rest = body.slice(colon + 1).trim();

        if (rest) addTopic(rest);
      }

      continue;
    }

    if (!subject) continue;

    if (item) {

      addTopic(body, item[1]);

    } else if (current) {

      current.title += ' ' + line;

    } else {

      addTopic(line);
    }
  }

  const unique = result.filter(topic => {

    const key = keyOf(
      topic.subject + '|' + topic.title
    );

    if (seen.has(key)) return false;

    seen.add(key);
    return true;
  });

  const ids = new Set(unique.map(topic => topic.id));

  for (const topic of unique) {
    if (topic.parentId && !ids.has(topic.parentId)) {
      delete topic.parentId;
    }
  }

  if (!unique.length) {
    throw new Error(
      'Nenhuma disciplina com topicos reconhecida. ' +
      'Confira o conteudo extraido.'
    );
  }

  if (unique.length > 500) {
    throw new Error(
      'Quantidade excepcional de topicos. ' +
      'Confira a secao programatica antes de prosseguir.'
    );
  }

  return unique;
}

// EDT_CONTEST_EXTRACTION_V1
function extractContestData(raw: string) {
  const lines = raw.split(/\r?\n/).map(line => line.trim());

  function candidates(pattern: RegExp): string[] {
    return Array.from(new Set(
      lines.flatMap(line => {
        const match = line.match(pattern);
        return match?.[1]?.trim() ? [match[1].trim()] : [];
      })
    ));
  }

  function dateValue(value: string): string {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    if (!match) return '';
    const iso = `${match[3]}-${match[2]}-${match[1]}`;
    const date = new Date(iso + 'T12:00:00Z');

    return Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === iso ? iso : '';
  }

  const institutions = candidates(
    /^(?:instituição|instituicao|órgão|orgao)\s*:\s*(.+)$/i
  );

  const boards = candidates(
    /^(?:banca|banca organizadora|organizadora)\s*:\s*(.+)$/i
  );

  const positions = candidates(
    /^(?:cargo(?:\s+pretendido)?|função|funcao|especialidade|emprego público|emprego publico|área de atuação|area de atuacao)\s*[:–—-]\s*(.+)$/i
  );

  const examDates = candidates(
    /^(?:data da prova|data prevista da prova|data de aplicação|data de aplicacao|prova objetiva|aplicação da prova objetiva|aplicacao da prova objetiva)\s*[:–—-]\s*(\d{2}\/\d{2}\/\d{4})(?:\s.*)?$/i
  ).map(dateValue).filter(Boolean);

  const publicationDates = candidates(
    /^(?:data da publicação|data da publicacao|publicação)\s*:\s*(\d{2}\/\d{2}\/\d{4})$/i
  ).map(dateValue).filter(Boolean);

  const questionCounts = candidates(
    /^(?:total de questões|número de questões|quantidade de questões)\s*:\s*(\d+)$/i
  );

  const totalPoints = candidates(
    /^(?:pontuação máxima|total de pontos|pontuação total)\s*:\s*(\d+(?:[,.]\d+)?)\s*(?:pontos?)?$/i
  );

  // EDT36A5_METADATA_V1
  const documentText = raw
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ');

  function addUnique(list: string[], value: string) {

    if (
      value &&
      !list.some(item =>
        item.toLowerCase() === value.toLowerCase()
      )
    ) {
      list.push(value);
    }
  }

  const court = documentText.match(
    /Tribunal de Justi[cç]a do Estado de S[aã]o Paulo/i
  );

  if (court) {
    addUnique(institutions, 'TJSP');
  }

  if (/\bVUNESP\b/i.test(documentText)) {
    addUnique(boards, 'VUNESP');
  }

  if (/Escrevente T[eé]cnico Judici[aá]rio/i.test(documentText)) {
    addUnique(positions, 'Escrevente Técnico Judiciário');
  }

  const examMatches = documentText.matchAll(
    /(?:aplica[cç][aã]o|realiza[cç][aã]o|data)\s+(?:da|das)\s+provas?\s*(?:objetiva[s]?)?[^.;]{0,180}?(\d{2}\/\d{2}\/\d{4})/gi
  );

  for (const match of examMatches) {
    addUnique(examDates, dateValue(match[1]));
  }

  const objectiveMatches = documentText.matchAll(
    /prova objetiva[^.;]{0,180}?(\d{1,3})\s+quest[oõ]es/gi
  );

  for (const match of objectiveMatches) {
    addUnique(questionCounts, match[1]);
  }

  const programCounts: number[] = [];

  try {

    const program = extractProgram(raw);

    for (const match of program.matchAll(
      /^\s*(\d{1,3})\s+quest[oõ]es\s*[:.]?\s*$/gim
    )) {
      programCounts.push(Number(match[1]));
    }

    if (programCounts.length > 1) {
      addUnique(
        questionCounts,
        String(programCounts.reduce((sum, n) => sum + n, 0))
      );
    }

  } catch {
    // Nao inventa quantidade quando a secao e ambigua.
  }

  // EDT36A11_DOCUMENT_METADATA
  const objectivePoints: string[] = [];
  const essayPoints: string[] = [];

  for (const match of documentText.matchAll(
    /(?:aplica[c\u00e7][a\u00e3]o|realiza[c\u00e7][a\u00e3]o)\s+da\s+prova\s+objetiva\s+(?:est[a\u00e1]\s+)?prevista\s+para\s+(?:o\s+dia\s+)?(\d{2}[./]\d{2}[./]\d{4})/gi
  )) {
    addUnique(examDates, dateValue(match[1].replace(/\./g, '/')));
  }

  for (const match of documentText.matchAll(
    /prova\s+(objetiva|discursiva(?:\s*\(reda[c\u00e7][a\u00e3]o\))?|reda[c\u00e7][a\u00e3]o)\s+ser[a\u00e1]\s+avaliada\s+na\s+escala\s+de\s+0\s*(?:\([^)]*\))?\s+a\s+(\d+(?:[,.]\d+)?)\s*(?:\([^)]*\))?\s+pontos/gi
  )) {
    addUnique(
      match[1].toLowerCase() === 'objetiva'
        ? objectivePoints
        : essayPoints,
      match[2]
    );
  }

  const distribution: string[] = [];

  try {
    const programLines = extractProgram(raw)
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean);

    for (let i = 1; i < programLines.length; i++) {
      const match = /^(\d{1,3})\s+quest[o\u00f5]es\s*[:.]?$/i.exec(programLines[i]);

      if (match) {
        addUnique(
          distribution,
          programLines[i - 1] + ': ' +
          Number(match[1]) +
          ' quest\u00f5es (total do grupo; conferir)'
        );
      }
    }
  } catch {
    // Conferencia manual.
  }

  const approvalEvidence = (
    documentText.match(
      /[^.!?]{0,180}(?:habilitad[oa]|eliminad[oa]|nota\s+(?:final|m[i\u00ed]nima))[^.!?]{0,260}/gi
    ) || []
  ).filter(line => /\d|por cento/i.test(line)).slice(0, 12);

  // EDT36_FINAL_METADATA
  const cleanDocument = documentText
    .replace(/\s*\|\s*/g, ' ')
    .replace(/\s+/g, ' ');

  for (const match of cleanDocument.matchAll(
    /prova\s+(objetiva|discursiva(?:\s*\(reda[c\u00e7][a\u00e3]o\))?)\s+ser[a\u00e1]\s+avaliada\s+na\s+escala\s+de\s+0\s*(?:\([^)]*\))?\s+a\s+(\d+(?:[,.]\d+)?)\s*(?:\([^)]*\))?\s+pontos/gi
  )) {
    addUnique(
      match[1].toLowerCase() === 'objetiva'
        ? objectivePoints
        : essayPoints,
      match[2]
    );
  }

  // Publicacao: somente datas explicitamente
  // associadas a publicacao deste edital.
  for (const match of cleanDocument.matchAll(
    /(?:data\s+da\s+publica[c\u00e7][a\u00e3]o\s*(?:deste\s+edital)?\s*[:\-]|(?:este\s+)?edital\s+(?:foi\s+)?publicado\s+em)\s*(\d{2}[./]\d{2}[./]\d{4})/gi
  )) {
    addUnique(
      publicationDates,
      dateValue(match[1].replace(/\./g, '/'))
    );
  }

  // Nao confunde maxima objetiva com nota final.
  if (!totalPoints.length) {
    if (objectivePoints.length === 1) {
      addUnique(
        totalPoints,
        'Objetiva: ' + objectivePoints[0] + ' pontos'
      );
    }

    if (essayPoints.length === 1) {
      addUnique(
        totalPoints,
        'Discursiva: ' + essayPoints[0] + ' pontos'
      );
    }
  }

  // Distribuicao por grupo declarado.
  distribution.length = 0;

  try {
    const program = extractProgram(raw);

    const programLines = program
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean);

    let group = '';

    for (const line of programLines) {
      const block = line.match(
        /^BLOCO\s+[IVXLCDM\d]+\s*[:|\u2013-]\s*(.+)$/i
      );

      if (block) {
        group = block[1].trim();
        continue;
      }

      if (
        /^(Atualidades|Matem[a\u00e1]tica|Inform[a\u00e1]tica|Racioc[i\u00ed]nio\s+L[o\u00f3]gico)$/i.test(line)
      ) {
        group = line;
        continue;
      }

      const count = line.match(
        /^(\d{1,3})\s+quest[o\u00f5]es\s*[:.]?$/i
      );

      if (count && group) {
        addUnique(
          distribution,
          group + ': ' + Number(count[1])
        );

        group = '';
      }
    }
  } catch {
    // Preserva a necessidade de conferencia.
  }

  const evidence = lines.filter(line =>
    /questões|questoes|pontuação|pontuacao|peso|pontos|eliminatóri|eliminatori|retificação|retificacao/i.test(line)
  ).slice(0, 200);

  return {
    institutions,
    boards,
    positions,
    examDates,
    publicationDates,
    questionCounts,
    totalPoints,
    objectivePoints,
    essayPoints,
    distribution,
    approvalEvidence,
    evidence
  };
}

function preserveProgress(
  incoming: Topic[],
  previous: Topic[]
): Topic[] {
  const old = new Map<string, Topic[]>();
  const counts = new Map<string, number>();

  for (const topic of previous) {
    const key = identity(topic);
    old.set(key, [...(old.get(key) || []), topic]);
  }

  for (const topic of incoming) {
    const key = identity(topic);
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const ids = new Map<string, string>();

  const merged = incoming.map(topic => {
    const key = identity(topic);
    const matches = old.get(key);

    if (matches?.length === 1 && counts.get(key) === 1) {
      const prior = matches[0];
      ids.set(topic.id, prior.id);

      return {
        ...topic,
        id: prior.id,
        done: prior.done,
        activities: prior.activities
      };
    }

    ids.set(topic.id, topic.id);
    return topic;
  });

  return merged.map(topic => ({
    ...topic,
    parentId: topic.parentId
      ? ids.get(topic.parentId)
      : undefined
  }));
}

export function EditalPage({
  userId,
  questions,
  progressMap,
  attempts,
  lawArticles,
  onReview, onStudy, onTheory, onLaw
}: {
  userId: string;
  questions: Question[];
  progressMap: Record<string, QuestionProgress>;
  attempts: AttemptLogItem[];
  lawArticles: LawArticleItem[];
  onReview: (selected: Question[]) => void;
  onStudy: (selected: Question[]) => void;
  onTheory: (subject:string,topic:string)=>void;
  onLaw: (ids:string[])=>void;
}) {
  const key = `studium:edital:v1:${userId}`;

  const [initial] = useState(() => {
    try {
      const draft = localStorage.getItem(key + ':draft-v1');
      return { value: readSaved(draft ? key + ':draft-v1' : key), error: '', draft: Boolean(draft) };
    } catch {
      return {
        value: empty,
        error: 'Falha ao ler o edital. Dados originais preservados.'
      };
    }
  });

  const [edict, setEdict] = useState(initial.value);

  // EDT_CONFIRMED_REMOTE_V1
  const confirmedKey = JSON.stringify([
    userId, edict.remoteId || ''
  ]);

  const [confirmedRemote, setConfirmedRemote] = useState<{
    key: string;
    revision: number;
    loaded: boolean;
    document: Record<string, unknown>;
    message: string;
  } | null>(null);

  const [confirmedBusy, setConfirmedBusy] = useState(false);
  const confirmedLock = useRef(false);
  const confirmedRequest = useRef(0);
  const confirmedActiveKey = useRef(confirmedKey);

  const currentConfirmed =
    confirmedRemote?.key === confirmedKey
      ? confirmedRemote
      : null;

  useEffect(() => {
    confirmedActiveKey.current = confirmedKey;
    confirmedRequest.current++;
    return () => {
      confirmedRequest.current++;
    };
  }, [confirmedKey]);

  async function loadConfirmedData() {
    if (!edict.remoteId || confirmedLock.current) return;

    confirmedLock.current = true;
    setConfirmedBusy(true);

    const key = confirmedKey;
    const request = ++confirmedRequest.current;

    const active = () =>
      confirmedActiveKey.current === key &&
      confirmedRequest.current === request;

    try {
      const { data, error } = await planningClient
        .from('edict_confirmed_data')
        .select('revision,document')
        .eq('user_id', userId)
        .eq('edict_id', edict.remoteId)
        .maybeSingle();

      if (error) throw error;

      if (!active()) return;

      const revision = Number(data?.revision || 0);

      if (!Number.isSafeInteger(revision) || revision < 0) {
        throw new Error('Versão inválida.');
      }

      const document = data?.document || {};

      if (
        typeof document !== 'object' ||
        Array.isArray(document)
      ) {
        throw new Error('Documento inválido.');
      }

      setConfirmedRemote({
        key,
        revision,
        loaded: true,
        document: document as Record<string, unknown>,
        message: data
          ? 'Dados conferidos recuperados.'
          : 'Nenhuma conferência registrada.'
      });
    } catch (error) {
      if (active()) {
        setConfirmedRemote({
          key,
          revision: 0,
          loaded: false,
          document: {},
          message: error instanceof Error
            ? error.message
            : 'Falha ao recuperar os dados.'
        });
      }
    } finally {
      confirmedLock.current = false;
      setConfirmedBusy(false);
    }
  }

  // EDT_CONFIRMED_RECOVERY_V1
  async function recoverConfirmedData() {
    if (
      !edict.remoteId ||
      !currentConfirmed?.loaded ||
      confirmedLock.current ||
      dirty ||
      remoteBusy ||
      syncPending ||
      busy
    ) return;

    const key = confirmedKey;
    const id = edict.remoteId;
    const storageKey = 'decorei-confirmed-pending:' + key;
    const request = ++confirmedRequest.current;

    const active = () =>
      confirmedActiveKey.current === key &&
      confirmedRequest.current === request;

    confirmedLock.current = true;
    setConfirmedBusy(true);

    try {
      const raw = localStorage.getItem(storageKey);

      if (!raw) {
        if (active()) {
          setConfirmedRemote({
            ...currentConfirmed,
            message: 'Nenhuma gravação interrompida.'
          });
        }
        return;
      }

      const pending = JSON.parse(raw);

      if (
        pending.id !== id ||
        !Number.isSafeInteger(pending.revision) ||
        pending.revision < 0 ||
        !pending.document ||
        typeof pending.document !== 'object' ||
        Array.isArray(pending.document)
      ) {
        throw new Error('Cópia local inválida. Preservada.');
      }

      function canonical(value: unknown): string {
        if (Array.isArray(value)) {
          return '[' + value.map(canonical).join(',') + ']';
        }

        if (value !== null && typeof value === 'object') {
          const record = value as Record<string, unknown>;

          return '{' + Object.keys(record).sort()
            .map(k => JSON.stringify(k) + ':' +
              canonical(record[k]))
            .join(',') + '}';
        }

        return JSON.stringify(value) ?? 'null';
      }

      if (
        currentConfirmed.revision === pending.revision + 1 &&
        canonical(currentConfirmed.document) ===
          canonical(pending.document)
      ) {
        localStorage.removeItem(storageKey);

        if (active()) {
          setConfirmedRemote({
            ...currentConfirmed,
            message: 'Gravação anterior localizada no servidor.'
          });
        }
        return;
      }

      if (currentConfirmed.revision !== pending.revision) {
        throw new Error(
          'Conflito de versão. Cópia local preservada.'
        );
      }

      const { data, error } = await planningClient.rpc(
        'decorei_save_confirmed_data_v1',
        {
          p_edict_id: id,
          p_expected_revision: pending.revision,
          p_document: pending.document
        }
      );

      if (error) throw error;

      if (
        !data?.saved ||
        data.edict_id !== id ||
        Number(data.revision) !== pending.revision + 1
      ) {
        throw new Error('Resposta inválida.');
      }

      localStorage.removeItem(storageKey);

      if (active()) {
        setConfirmedRemote({
          key,
          revision: Number(data.revision),
          loaded: true,
          document: pending.document,
          message: 'Gravação interrompida recuperada.'
        });
      }
    } catch (error) {
      if (active()) {
        setConfirmedRemote({
          ...currentConfirmed,
          message: error instanceof Error
            ? error.message
            : 'Falha na recuperação. Cópia preservada.'
        });
      }
    } finally {
      confirmedLock.current = false;
      setConfirmedBusy(false);
    }
  }

  async function saveConfirmedData() {
    if (
      !edict.remoteId ||
      !currentConfirmed?.loaded ||
      confirmedLock.current ||
      dirty ||
      remoteBusy ||
      syncPending ||
      busy
    ) return;

    const key = confirmedKey;
    const id = edict.remoteId;
    const revision = currentConfirmed.revision;
    const request = ++confirmedRequest.current;

    const document = {
      ...currentConfirmed.document,
      name: edict.name,
      institution: edict.institution || '',
      examBoard: edict.examBoard || '',
      positionName: edict.positionName || '',
      examDate: edict.examDate || '',
      publicationDate: edict.publicationDate || '',
      sourceUrl: edict.sourceUrl || '',
      extractionCandidates: contestData,
      subjectScores: scoresValid
        ? scoreValues
        : confirmedScores,
      confirmationType: 'manual_metadata_review',
      confirmedAt: new Date().toISOString()
    };

    confirmedLock.current = true;
    setConfirmedBusy(true);

    const active = () =>
      confirmedActiveKey.current === key &&
      confirmedRequest.current === request;

    try {
      if (localStorage.getItem(
        'decorei-confirmed-pending:' + key
      )) {
        throw new Error(
          'Existe uma gravação pendente. Carregue e recupere.'
        );
      }

      localStorage.setItem(
        'decorei-confirmed-pending:' + key,
        JSON.stringify({ id, revision, document })
      );

      const { data, error } = await planningClient.rpc(
        'decorei_save_confirmed_data_v1',
        {
          p_edict_id: id,
          p_expected_revision: revision,
          p_document: document
        }
      );

      if (error) throw error;

      if (
        !data?.saved ||
        data.edict_id !== id ||
        Number(data.revision) !== revision + 1
      ) {
        throw new Error('Resposta de gravação inválida.');
      }

      localStorage.removeItem(
        'decorei-confirmed-pending:' + key
      );

      if (active()) {
        setConfirmedRemote({
          key,
          revision: revision + 1,
          loaded: true,
          document,
          message: 'Conferência registrada com histórico.'
        });
      }
    } catch (error) {
      if (active()) {
        setConfirmedRemote({
          ...currentConfirmed,
          loaded: false,
          message:
            'Gravação não confirmada. Cópia local preservada. ' +
            (error instanceof Error ? error.message : '')
        });
      }
    } finally {
      confirmedLock.current = false;
      setConfirmedBusy(false);
    }
  }

  // EDT_CONFIRMED_SCORES_V1
  type ConfirmedScore = {
    questions: string;
    pointsPerQuestion: string;
    maximumPoints: string;
    evidence: string;
  };

  const [scoreDraft, setScoreDraft] = useState<{
    key: string;
    values: Record<string, ConfirmedScore>;
  } | null>(null);

  const emptyScore: ConfirmedScore = {
    questions: '',
    pointsPerQuestion: '',
    maximumPoints: '',
    evidence: ''
  };

  const storedScores =
    currentConfirmed?.document.subjectScores;

  const confirmedScores =
    storedScores &&
    typeof storedScores === 'object' &&
    !Array.isArray(storedScores)
      ? storedScores as Record<string, ConfirmedScore>
      : {};

  // EDT30_SCORE_DRAFT_V2
  const scoreRevision =
    currentConfirmed?.revision ?? 0;

  const scoreStorageKey =
    'decorei:edict:score-draft:' +
    confirmedKey + ':' + scoreRevision;

  const [scoreRecoveryMessage, setScoreRecoveryMessage] =
    useState('');

  const scoreDraftLoadedKey = useRef('');

  useEffect(() => {
    scoreDraftLoadedKey.current = '';
    setScoreRecoveryMessage('');

    if (!currentConfirmed) return;

    try {
      const raw = localStorage.getItem(scoreStorageKey);

      if (raw) {
        const stored = JSON.parse(raw);

        if (
          stored &&
          stored.key === confirmedKey &&
          stored.revision === scoreRevision &&
          stored.values &&
          typeof stored.values === 'object' &&
          !Array.isArray(stored.values)
        ) {
          const recovered: Record<string, ConfirmedScore> = {};

          for (const [subject, value] of Object.entries(
            stored.values
          )) {
            if (!value || typeof value !== 'object') continue;

            const item = value as Partial<ConfirmedScore>;

            if (
              typeof item.questions !== 'string' ||
              typeof item.pointsPerQuestion !== 'string' ||
              typeof item.maximumPoints !== 'string' ||
              typeof item.evidence !== 'string'
            ) continue;

            recovered[subject] = {
              questions: item.questions,
              pointsPerQuestion: item.pointsPerQuestion,
              maximumPoints: item.maximumPoints,
              evidence: item.evidence
            };
          }

          setScoreDraft(previous =>
            previous?.key === confirmedKey
              ? previous
              : {
                  key: confirmedKey,
                  values: recovered
                }
          );

          setScoreRecoveryMessage(
            'Rascunho de pontuação recuperado neste dispositivo.'
          );
        }
      }

      scoreDraftLoadedKey.current = scoreStorageKey;

    } catch {
      setScoreRecoveryMessage(
        'Não foi possível recuperar o rascunho local.'
      );
    }
  }, [
    scoreStorageKey,
    confirmedKey,
    scoreRevision,
    Boolean(currentConfirmed)
  ]);

  useEffect(() => {
    if (
      !currentConfirmed ||
      scoreDraftLoadedKey.current !== scoreStorageKey ||
      scoreDraft?.key !== confirmedKey
    ) return;

    try {
      localStorage.setItem(
        scoreStorageKey,
        JSON.stringify({
          key: confirmedKey,
          revision: scoreRevision,
          values: scoreDraft.values,
          savedAt: new Date().toISOString()
        })
      );
    } catch {
      setScoreRecoveryMessage(
        'Não foi possível salvar o rascunho local.'
      );
    }
  }, [
    scoreDraft,
    scoreStorageKey,
    confirmedKey,
    scoreRevision,
    Boolean(currentConfirmed)
  ]);

  // EDT30_REMOTE_SCORE_V1
  const scoreRemoteStatus = useEdictRemoteState(
    edict?.remoteId,
    'scores',
    scoreStorageKey,
    scoreRevision,
    Boolean(currentConfirmed)
  );

  const scoreValues =
    scoreDraft?.key === confirmedKey
      ? scoreDraft.values
      : confirmedScores;

  const scoreSubjects = Array.from(new Set(
    edict.topics.map(topic => topic.subject)
  ));

  function changeScore(
    subject: string,
    fieldName: keyof ConfirmedScore,
    value: string
  ) {
    setScoreDraft({
      key: confirmedKey,
      values: {
        ...scoreValues,
        [subject]: {
          ...emptyScore,
          ...scoreValues[subject],
          [fieldName]: value
        }
      }
    });
  }

  function scoreNumber(value: string): number {
    return value.trim()
      ? Number(value.replace(',', '.'))
      : NaN;
  }

  function scoreMaximum(score: ConfirmedScore): number {
    const maximum = scoreNumber(score.maximumPoints);

    if (Number.isFinite(maximum)) return maximum;

    return scoreNumber(score.questions) *
      scoreNumber(score.pointsPerQuestion);
  }

  function validScore(score: ConfirmedScore): boolean {
    const questions = scoreNumber(score.questions);
    const perQuestion = scoreNumber(score.pointsPerQuestion);
    const maximum = scoreNumber(score.maximumPoints);
    const total = scoreMaximum(score);

    if (
      score.questions.trim() &&
      (!Number.isSafeInteger(questions) || questions < 0)
    ) return false;

    if (
      score.pointsPerQuestion.trim() &&
      (!Number.isFinite(perQuestion) || perQuestion < 0)
    ) return false;

    if (
      score.maximumPoints.trim() &&
      (!Number.isFinite(maximum) || maximum < 0)
    ) return false;

    if (
      Number.isFinite(questions) &&
      Number.isFinite(perQuestion) &&
      Number.isFinite(maximum) &&
      Math.abs(questions * perQuestion - maximum) > 0.000001
    ) return false;

    return Number.isFinite(total) &&
      total >= 0 &&
      Boolean(score.evidence.trim());
  }

  const scoresValid =
    scoreSubjects.length > 0 &&
    scoreSubjects.every(subject =>
      validScore({
        ...emptyScore,
        ...scoreValues[subject]
      })
    ) &&
    scoreSubjects.some(subject =>
      scoreMaximum({
        ...emptyScore,
        ...scoreValues[subject]
      }) > 0
    );

  const confirmedScoresValid =
    scoreSubjects.length > 0 &&
    scoreSubjects.every(subject =>
      validScore({
        ...emptyScore,
        ...confirmedScores[subject]
      })
    ) &&
    scoreSubjects.some(subject =>
      scoreMaximum({
        ...emptyScore,
        ...confirmedScores[subject]
      }) > 0
    );

  // EDT_SCORE_EXTRACTION_V1
  const extractedScores = useMemo(() => {
    type Candidate = {
      score: ConfirmedScore;
      line: number;
      context: string;
    };

    const result: Record<string, Candidate[]> =
      Object.create(null);

    const normalize = (value: string) =>
      value.normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();

    const lines = edict.raw.split(/\r?\n/);

    let columns: Array<
      'questions' | 'pointsPerQuestion' | 'maximumPoints'
    > = [];

    let context = '';

    const numeric = /^\d+(?:[,.]\d+)?$/;

    function splitCells(line: string): string[] {
      return line
        .trim()
        .replace(/^\|+|\|+$/g, '')
        .split(/\s*\|\s*|\t+|\s{2,}/)
        .map(cell => cell.trim())
        .filter(Boolean);
    }

    function add(
      subject: string,
      score: ConfirmedScore,
      line: number
    ) {
      if (!validScore(score)) return;

      const list = result[subject] || [];

      if (!list.some(item =>
        item.score.questions === score.questions &&
        item.score.pointsPerQuestion === score.pointsPerQuestion &&
        item.score.maximumPoints === score.maximumPoints &&
        item.context === context
      )) {
        list.push({ score, line, context });
      }

      result[subject] = list;
    }

    for (let index = 0; index < lines.length; index++) {
      const original = lines[index].trim();
      const normalized = normalize(original);

      if (!original) continue;

      // EDT29_CARGO_CONTEXT_V2
      if (/^(cargo(?:\s+pretendido)?|especialidade|funcao|emprego publico|area de atuacao)\s*[:–—-]/i.test(normalized)) {
        context = original;
        columns = [];
        continue;
      }

      const cells = splitCells(original);

      const header = cells.map(normalize);

      if (
        header.length >= 2 &&
        /^(materia|materias|disciplina|disciplinas|conhecimento|conhecimentos|conteudo|conteudo programatico|area|area de conhecimento|componentes curriculares)$/
          .test(header[0])
      ) {
        const detected = header.slice(1).map(cell => {
          if (
            /^(questoes|numero de questoes|quantidade de questoes|n de questoes|n[.º°o]*\s*de questoes|qtd\.?\s*(de\s*)?questoes|total de questoes|numero de itens)$/
              .test(cell)
          ) return 'questions';

          if (
            /^(peso|peso unitario|pontos por questao|valor da questao|valor por questao|pontuacao por questao|valor unitario)$/
              .test(cell)
          ) return 'pointsPerQuestion';

          if (
            /^(total|pontos|pontuacao maxima|total de pontos|pontuacao total)$/
              .test(cell)
          ) return 'maximumPoints';

          return null;
        });

        columns =
          detected.every(Boolean) &&
          new Set(detected).size === detected.length
            ? detected as typeof columns
            : [];

        continue;
      }

      for (const subject of scoreSubjects) {
        const label = normalize(subject);

        if (
          columns.length &&
          cells.length === columns.length + 1 &&
          normalize(cells[0]) === label &&
          cells.slice(1).every(cell => numeric.test(cell))
        ) {
          const score: ConfirmedScore = {
            questions: '',
            pointsPerQuestion: '',
            maximumPoints: '',
            evidence: `Linha ${index + 1}: ${original}`
          };

          columns.forEach((column, position) => {
            score[column] = cells[position + 1];
          });

          add(subject, score, index + 1);
          continue;
        }

        const escaped = label.replace(
          /[.*+?^${}()|[\]\\]/g,
          '\\$&'
        );

        const explicit = normalized.match(
          new RegExp(
            '^' + escaped +
            '\\s*[:–—-]\\s*' +
            '(\\d+(?:[,.]\\d+)?)\\s*pontos?\\.?$'
          )
        );

        if (explicit) {
          add(subject, {
            questions: '',
            pointsPerQuestion: '',
            maximumPoints: explicit[1],
            evidence: `Linha ${index + 1}: ${original}`
          }, index + 1);
        }

        const detailed = normalized.match(
          new RegExp(
            '^' + escaped +
            '\\s*[:–—-]\\s*' +
            '(\\d+)\\s*questoes?\\s*[,;–—-]\\s*' +
            '(\\d+(?:[,.]\\d+)?)\\s*' +
            'pontos?\\s*por\\s*questao\\.?$'
          )
        );

        if (detailed) {
          add(subject, {
            questions: detailed[1],
            pointsPerQuestion: detailed[2],
            maximumPoints: '',
            evidence: `Linha ${index + 1}: ${original}`
          }, index + 1);
        }
      }
    }

    return result;
  }, [edict.raw, edict.topics]);

  function importScoreCandidate(
    subject: string,
    candidate: ConfirmedScore
  ) {
    const previous = {
      ...emptyScore,
      ...scoreValues[subject]
    };

    setScoreDraft({
      key: confirmedKey,
      values: {
        ...scoreValues,
        [subject]: {
          questions:
            previous.questions || candidate.questions,
          pointsPerQuestion:
            previous.pointsPerQuestion ||
            candidate.pointsPerQuestion,
          maximumPoints:
            previous.maximumPoints ||
            candidate.maximumPoints,
          evidence:
            previous.evidence || candidate.evidence
        }
      }
    });
  }

  // EDT_CONTEST_REVIEW_V1
  const contestData = useMemo(
    () => extractContestData(edict.raw),
    [edict.raw]
  );

  // EDT36A5_PROGRAM_VIEW
  const programView = useMemo(() => {

    if (!edict.raw.trim()) {
      return { text: '', isolated: false };
    }

    try {

      const text = extractProgram(edict.raw);

      return {
        text,
        isolated: text.trim() !== edict.raw.trim()
      };

    } catch {
      return {
        text: edict.raw,
        isolated: false
      };
    }

  }, [edict.raw]);

  const [revisionProposal, setRevisionProposal] = useState<{
    base: Edict;
    topics: Topic[];
    added: number;
    retained: number;
    absent: Topic[];
  } | null>(null);

  function applyContestMetadata() {
    if (remoteLock.current || busy) return;

    const unique = (values: string[]) =>
      values.length === 1 ? values[0] : undefined;

    update({
      ...edict,
      institution: edict.institution ||
        unique(contestData.institutions),
      examBoard: edict.examBoard ||
        unique(contestData.boards),
      positionName: edict.positionName ||
        unique(contestData.positions),
      examDate: edict.examDate ||
        unique(contestData.examDates),
      publicationDate: edict.publicationDate ||
        unique(contestData.publicationDates)
    });

    setMessage(
      'Dados inequívocos preenchidos. Confira antes de salvar.'
    );
  }

  const [stage, setStage] = useState<Stage>(
    initial.draft ? (initial.value.topics.length ? 'preview' : 'import') : initial.value.topics.length ? 'planning' : 'import'
  );

  const [error, setError] = useState(initial.error);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(Boolean(initial.draft));
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [scoreExpanded, setScoreExpanded] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [remoteList, setRemoteList] =
    useState<RemoteEdictSummary[]>([]);
  const [remoteBusy, setRemoteBusy] = useState(false);
  // EDT_INLINE_CONFIRM_V1
  const remoteLock = useRef(false);
  const [confirmation, setConfirmation] = useState<{
    message: string;
    action: () => void;
  } | null>(null);

  const [syncPending, setSyncPending] = useState(() =>
    localStorage.getItem(`${key}:sync-pending`) === 'true'
  );

  function markSyncPending(value: boolean) {
    setSyncPending(value);
    try {
      localStorage.setItem(
        `${key}:sync-pending`, String(value)
      );
    } catch {
      // Estado em memoria preservado.
    }
  }

  function confirmInline(
    message: string,
    action: () => void
  ) {
    setConfirmation({ message, action });
  }

  const metadataFields = [
    ['institution', 'Instituição', 'text'],
    ['examBoard', 'Banca', 'text'],
    ['positionName', 'Cargo', 'text'],
    ['examDate', 'Data da prova', 'date'],
    ['publicationDate', 'Data da publicação', 'date'],
    ['sourceUrl', 'Fonte oficial do edital', 'url']
  ] as const;

  // LEX_EDICT_ARCHIVE_V1: reversible removal, no cascading deletes.
  async function archiveSavedEdict(item: RemoteEdictSummary) {
    if (remoteLock.current || remoteBusy || busy || dirty || syncPending || item.id === edict.remoteId) return;
    remoteLock.current = true;
    setRemoteBusy(true);
    try {
      if (!await uiConfirm(`Remover "${item.title}" da lista de editais ativos? O edital será arquivado, sem apagar questões ou históricos.`)) return;
      const auth = await planningClient.auth.getUser();
      if (auth.error || auth.data.user?.id !== userId) throw new Error('Sessão alterada.');
      const result = await planningClient.from('study_edicts')
        .update({status:'archived'})
        .eq('user_id',userId).eq('id',item.id).eq('updated_at',item.updated_at)
        .neq('status','archived').select('id').single();
      if (result.error || result.data?.id !== item.id) throw new Error(result.error?.message || 'Edital alterado. Atualize a lista.');
      setRemoteList(old => old.filter(row => row.id !== item.id));
      setMessage('Edital arquivado. Questões e históricos preservados.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      remoteLock.current = false;
      setRemoteBusy(false);
      await refreshRemoteList();
    }
  }

  const [archivedEdicts, setArchivedEdicts] = useState<RemoteEdictSummary[]>([]);
  // LEX_FINAL_18: permanent deletion only from the archive.
  async function deleteArchivedEdict(item: RemoteEdictSummary) {
    if (remoteLock.current || remoteBusy || busy || dirty || syncPending || item.id === edict.remoteId) return;
    remoteLock.current = true;
    setRemoteBusy(true);
    try {
      if (!await uiConfirm(`Excluir definitivamente "${item.title}"? Os tópicos, vínculos, progresso e planejamentos dependentes poderão ser apagados. Esta ação não pode ser desfeita.`)) return;
      const auth = await planningClient.auth.getUser();
      if (auth.error || auth.data.user?.id !== userId) throw new Error('Sessão alterada.');
      const result = await planningClient.from('study_edicts')
        .delete().eq('user_id', userId).eq('id', item.id)
        .eq('updated_at', item.updated_at).eq('status', 'archived')
        .select('id').single();
      if (result.error || result.data?.id !== item.id) throw new Error(result.error?.message || 'Exclusão não confirmada. Atualize a lista.');
      setArchivedEdicts(old => old.filter(row => row.id !== item.id));
      setMessage('Edital excluído definitivamente do banco remoto.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      remoteLock.current = false;
      setRemoteBusy(false);
      await refreshRemoteList();
    }
  }

  async function restoreSavedEdict(item: RemoteEdictSummary) {
    if (remoteLock.current || remoteBusy || busy || dirty || syncPending) return;
    remoteLock.current = true;
    setRemoteBusy(true);
    try {
      if (!await uiConfirm(`Restaurar "${item.title}" para revisão?`)) return;
      const auth = await planningClient.auth.getUser();
      if (auth.error || auth.data.user?.id !== userId) throw new Error('Sessão alterada.');
      const result = await planningClient.from('study_edicts')
        .update({status:'review_required'})
        .eq('user_id',userId).eq('id',item.id).eq('updated_at',item.updated_at)
        .eq('status','archived').select('id').single();
      if (result.error || result.data?.id !== item.id) throw new Error(result.error?.message || 'Edital alterado. Atualize a lista.');
      setMessage('Edital restaurado para revisão.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      remoteLock.current = false;
      setRemoteBusy(false);
      await refreshRemoteList();
    }
  }

  async function refreshRemoteList() {
    try {
      setRemoteList(await listEdicts(userId));
      const archived = await planningClient.from('study_edicts').select('id,title,updated_at')
        .eq('user_id',userId).eq('status','archived').order('updated_at',{ascending:false}).limit(100);
      if (archived.error) throw new Error(archived.error.message);
      setArchivedEdicts(archived.data || []);
    } catch (e) {
      setError(
        'Falha ao consultar editais: ' +
        (e instanceof Error ? e.message : String(e))
      );
    }
  }

  useEffect(() => {
    void refreshRemoteList();
  }, [userId]);

  function preserveLocalSnapshot(value: Edict) {
    const snapshotKey =
      `${key}:snapshot:${crypto.randomUUID()}`;

    localStorage.setItem(
      snapshotKey,
      JSON.stringify(value)
    );
  }

  // EDT_REVISION_RECEIPT_V1
  function canonicalRevision(value: unknown): string {
    if (Array.isArray(value)) {
      return '[' +
        value.map(canonicalRevision).join(',') + ']';
    }

    if (value !== null && typeof value === 'object') {
      const record = value as Record<string, unknown>;

      return '{' + Object.keys(record)
        .filter(key => record[key] !== undefined)
        .sort()
        .map(key =>
          JSON.stringify(key) + ':' +
          canonicalRevision(record[key])
        )
        .join(',') + '}';
    }

    return JSON.stringify(value) ?? 'null';
  }

  // EDT_TRANSACTIONAL_REVISION_V1
  function revisionPendingKey(id: string) {
    return 'decorei-revision-pending:' +
      JSON.stringify([userId, id]);
  }

  async function synchronizeEdict() {
    if (remoteLock.current || busy || initial.error) return;

    if (!edict.topics.length || !edict.name.trim() ||
        edict.topics.some(t =>
          !t.title.trim() || !t.subject.trim()
        )) {
      setError('Revise o nome e os tópicos antes de sincronizar.');
      return;
    }

    remoteLock.current = true;
    setRemoteBusy(true);
    setError('');

    try {
      const candidate = {
        ...edict,
        remoteId: edict.remoteId || crypto.randomUUID(),
        remoteRevision: edict.remoteRevision ?? 0
      };

      preserveLocalSnapshot(edict);

      // Persiste a identidade antes da chamada remota.
      // Uma falha de rede não deve gerar outro edital.
      if (!save(candidate)) return;

      const pendingRevisionKey =
        revisionPendingKey(candidate.remoteId);

      const pendingRevisionRaw =
        localStorage.getItem(pendingRevisionKey);

      let result: { revision: number };

      if (pendingRevisionRaw) {
        const pending = JSON.parse(pendingRevisionRaw);

        if (
          pending.id !== candidate.remoteId ||
          pending.baseRevision !== candidate.remoteRevision ||
          candidate.remoteRevision < 1
        ) {
          throw new Error(
            'Retificação pendente com versão incompatível. ' +
            'A cópia local foi preservada.'
          );
        }

        if (
          !pending.approvedDocument ||
          typeof pending.approvedDocument !== 'object'
        ) {
          throw new Error(
            'Proposta anterior sem documento integral. ' +
            'Cópia local preservada para conferência.'
          );
        }

        if (
          canonicalRevision(candidate) !==
          canonicalRevision(pending.approvedDocument)
        ) {
          throw new Error(
            'O documento foi alterado após a aprovação. ' +
            'A retificação não foi enviada.'
          );
        }

        const receipt = await planningClient.rpc(
          'decorei_revision_receipt_v1',
          {
            p_edict_id: candidate.remoteId,
            p_base_revision: pending.baseRevision,
            p_document: pending.approvedDocument
          }
        );

        if (receipt.error) {
          throw new Error(receipt.error.message);
        }

        if (
          receipt.data?.applied === true &&
          typeof receipt.data.history_id === 'string' &&
          Number(receipt.data.current_revision) ===
            pending.baseRevision + 1
        ) {
          result = {
            revision: pending.baseRevision + 1
          };
        } else {
          if (receipt.data?.retry_allowed !== true) {
            throw new Error(
              'Conflito remoto. Retificação preservada.'
            );
          }

          const { data, error } = await planningClient.rpc(
            'decorei_apply_revision_v1',
            {
              p_edict_id: candidate.remoteId,
              p_expected_revision: pending.baseRevision,
              p_document: pending.approvedDocument
            }
          );

          if (error) throw new Error(error.message);

          if (
            !data ||
            data.saved !== true ||
            data.id !== candidate.remoteId ||
            data.revision !== pending.baseRevision + 1 ||
            data.progress_preserved !== true ||
            typeof data.revision_history_id !== 'string'
          ) {
            throw new Error(
              'Aplicação da retificação não confirmada.'
            );
          }

          result = { revision: data.revision };
        }
      } else {
        result = await saveRemoteEdict(
          candidate.remoteId,
          candidate.remoteRevision,
          candidate
        );
      }

      const synchronized = {
        ...candidate,
        remoteRevision: result.revision
      };

      if (!save(synchronized)) {
        setError(
          'Banco atualizado, mas a cópia local falhou. ' +
          'Abra novamente o edital salvo no Supabase.'
        );
        return;
      }

      if (pendingRevisionRaw) {
        localStorage.removeItem(pendingRevisionKey);
      }

      markSyncPending(false);

      setMessage(
        pendingRevisionRaw
          ? 'Retificação aplicada com histórico e progresso preservado.'
          : 'Edital sincronizado com o Supabase.'
      );
      await refreshRemoteList();
    } catch (e) {
      setError(
        'Sincronização não confirmada. Cópia local preservada. ' +
        (e instanceof Error ? e.message : String(e))
      );
    } finally {
      remoteLock.current = false;
      setRemoteBusy(false);
    }
  }

  async function openRemote(id: string) {
    if (remoteLock.current || busy || initial.error) return;



    remoteLock.current = true;
    setRemoteBusy(true);
    setError('');

    try {
      preserveLocalSnapshot(edict);

      const document = await loadEdict(userId, id);

      if (!save(document)) return;

      setStage(document.topics.length ? 'tracking' : 'import');
      setEditing(null);
      setCollapsed([]);
      setSearch('');
      setFilter('all');
      markSyncPending(false);
      setMessage('Edital recuperado do Supabase.');
    } catch (e) {
      setError(
        e instanceof Error ? e.message : String(e)
      );
    } finally {
      remoteLock.current = false;
      setRemoteBusy(false);
    }
  }

  // EDT36A6B_CLEAR_V2
  const [clearImportPending, setClearImportPending] =
    useState(false);

  // EDT36A7_EXPORT_V1
  function exportEdictConference() {

    if (!edict.topics.length) {
      setError('Nenhum topico disponivel para exportacao.');
      return;
    }

    try {

      const lines: string[] = [];

      const groups = new Map<string, Topic[]>();

      for (const topic of edict.topics) {

        const subject = topic.subject || 'A classificar';

        const list = groups.get(subject) || [];

        list.push(topic);

        groups.set(subject, list);
      }

      lines.push(
        'LEX STUDIUM - CONFERENCIA DO EDITAL',
        '='.repeat(72),
        '',
        'Exportado em: ' +
          new Date().toLocaleString('pt-BR'),
        'Nome: ' + (edict.name || 'Nao informado'),
        'Instituicao: ' + (edict.institution || 'Nao informado'),
        'Banca: ' + (edict.examBoard || 'Nao informado'),
        'Cargo: ' + (edict.positionName || 'Nao informado'),
        'Data da prova: ' + (edict.examDate || 'Nao informado'),
        'Publicacao: ' + (edict.publicationDate || 'Nao informado'),
        'Fonte: ' + (edict.source || 'Nao informado'),
        'URL oficial: ' + (edict.sourceUrl || 'Nao informado'),
        '',
        'TOTAL DE MATERIAS: ' + groups.size,
        'TOTAL DE TOPICOS: ' + edict.topics.length,
        '',
        'DISTRIBUICAO POR MATERIA',
        '-'.repeat(72)
      );

      for (const [subject, topics] of groups) {

        const parents = topics.filter(
          topic => !topic.parentId
        ).length;

        const children = topics.filter(
          topic => Boolean(topic.parentId)
        ).length;

        lines.push(
          subject + ': ' +
          topics.length + ' registros | ' +
          parents + ' principais | ' +
          children + ' subordinados'
        );
      }

      lines.push(
        '',
        'ESTRUTURA COMPLETA',
        '='.repeat(72)
      );

      let subjectNumber = 0;
      let exportedCount = 0;

      const visited = new Set<string>();

      for (const [subject, topics] of groups) {

        subjectNumber++;

        lines.push(
          '',
          subjectNumber + '. ' + subject.toUpperCase(),
          '-'.repeat(72),
          'Quantidade: ' + topics.length,
          ''
        );

        const ids = new Set(
          topics.map(topic => topic.id)
        );

        function writeTopic(
          topic: Topic,
          number: string,
          depth: number
        ) {

          if (visited.has(topic.id)) return;

          visited.add(topic.id);
          exportedCount++;

          const indent = '  '.repeat(
            Math.min(depth, 12)
          );

          lines.push(
            indent +
            number + ' ' +
            (topic.done ? '[X] ' : '[ ] ') +
            topic.title
          );

          lines.push(
            indent + '    ID: ' + topic.id
          );

          if (topic.parentId) {

            lines.push(
              indent + '    PAI: ' + topic.parentId
            );
          }

          const children = topics.filter(
            item => item.parentId === topic.id
          );

          children.forEach((child, index) => {

            writeTopic(
              child,
              number + '.' + (index + 1),
              depth + 1
            );
          });
        }

        const roots = topics.filter(
          topic =>
            !topic.parentId ||
            !ids.has(topic.parentId)
        );

        roots.forEach((topic, index) => {

          writeTopic(
            topic,
            subjectNumber + '.' + (index + 1),
            0
          );
        });

        // Garante que registros com hierarquia
        // inconsistente tambem sejam exportados.

        for (const topic of topics) {

          if (!visited.has(topic.id)) {

            lines.push(
              '[ATENCAO: HIERARQUIA INCONSISTENTE]'
            );

            writeTopic(
              topic,
              subjectNumber + '.R',
              0
            );
          }
        }
      }

      lines.push(
        '',
        '='.repeat(72),
        'REGISTROS EXPORTADOS: ' + exportedCount,
        'REGISTROS ESPERADOS: ' + edict.topics.length,
        'INTEGRIDADE DA EXPORTACAO: ' +
          (exportedCount === edict.topics.length
            ? 'OK'
            : 'DIVERGENCIA'),
        '',
        'CONTEUDO PROGRAMATICO ORIGINAL',
        '='.repeat(72)
      );

      try {

        lines.push(extractProgram(edict.raw));

      } catch {

        lines.push(
          'Secao programatica nao isolada.',
          edict.raw
        );
      }

      lines.push(
        '',
        '='.repeat(72),
        'DADOS COMPLETOS DOS TOPICOS - JSON',
        '='.repeat(72),
        JSON.stringify(edict.topics, null, 2),
        '',
        'FIM DO RELATORIO'
      );

      const blob = new Blob(
        ['\uFEFF' + lines.join('\r\n')],
        { type: 'text/plain;charset=utf-8' }
      );

      const url = URL.createObjectURL(blob);

      const link = document.createElement('a');

      link.href = url;

      link.download =
        'LEX_EDITAL_CONFERENCIA_' +
        new Date().toISOString()
          .replace(/[:.]/g, '-') +
        '.txt';

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(
        () => URL.revokeObjectURL(url),
        1000
      );

      setError('');

      setMessage(
        'Relatorio de conferencia gerado: ' +
        exportedCount + ' topicos.'
      );

    } catch (error) {

      setError(
        'Falha na exportacao: ' +
        (error instanceof Error
          ? error.message
          : String(error))
      );
    }
  }

  function requestClearImport() {

    if (busy || remoteBusy || remoteLock.current) {
      setError('Aguarde a operacao atual terminar.');
      return;
    }

    setClearImportPending(true);
  }

  function executeClearImport() {

    if (busy || remoteBusy || remoteLock.current) {
      return;
    }

    try {

      const next: Edict = {
        ...empty,
        topics: []
      };

      // Preserva uma copia recuperavel, sem excluir
      // nenhum edital confirmado no Supabase.

      if (
        edict.name ||
        edict.raw ||
        edict.topics.length
      ) {
        preserveLocalSnapshot(edict);
      }

      // Substitui explicitamente o rascunho persistido.
      // Nao depende apenas de removeItem.

      localStorage.setItem(
        key,
        JSON.stringify(next)
      );

      localStorage.setItem(
        key + ':sync-pending',
        'false'
      );

      localStorage.removeItem(key + ':draft-v1');
      setEdict(next);
      markSyncPending(false);
      setDirty(false);
      setRevisionProposal(null);
      setConfirmation(null);
      setClearImportPending(false);
      setStage('import');
      setEditing(null);
      setCollapsed([]);
      setSearch('');
      setFilter('all');
      setError('');

      setMessage(
        'Importacao limpa. Editais confirmados preservados.'
      );

    } catch (error) {

      setError(
        'Nao foi possivel limpar a importacao: ' +
        (error instanceof Error
          ? error.message
          : String(error))
      );
    }
  }

  function newEdict() {
    if (remoteLock.current || busy || initial.error) return;



    try {
      preserveLocalSnapshot(edict);
      update({ ...empty, topics: [] });
      markSyncPending(false);
      setStage('import');
      setEditing(null);
      setCollapsed([]);
      setSearch('');
      setFilter('all');
      setError('');
    } catch {
      setError('Não foi possível preservar o edital atual.');
    }
  }

  useEffect(() => {
    if (!dirty) return;

    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handler);

    return () =>
      window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  function update(next: Edict) {
    if (remoteLock.current) return;
    // EDT28_PERSIST_01: separate unconfirmed draft from confirmed document.
    try {
      localStorage.setItem(key + ':draft-v1', JSON.stringify(next));
    } catch {
      setError('Falha ao guardar rascunho. Exporte antes de fechar.');
    }
    setEdict(next);
    setDirty(true);
    setMessage('');
  }

  function save(next: Edict = edict) {
    if (initial.error) return false;

    if (!next.name.trim()) {
      setError('Informe o nome do edital.');
      return false;
    }

    if (next.topics.some(t =>
      !t.subject.trim() || !t.title.trim()
    )) {
      setError('Preencha todas as matérias e tópicos.');
      return false;
    }

    try {
      const current = localStorage.getItem(key);
      const backupKey = `${key}:backup-before-v2`;

      if (current && !localStorage.getItem(backupKey)) {
        localStorage.setItem(backupKey, current);
      }

      localStorage.setItem(key, JSON.stringify(next));
      localStorage.removeItem(key + ':draft-v1');

      setEdict(next);
      setDirty(false);
      if (!remoteLock.current && next.remoteId) {
        markSyncPending(true);
      }
      setError('');
      setMessage('Alterações salvas neste navegador.');
      return true;
    } catch {
      setError('Falha ao salvar. O rascunho permanece na tela.');
      return false;
    }
  }

  // EDT36A3_IMPORT_FLOW
  async function importFile(file: File) {
    if (remoteLock.current || busy || remoteBusy) {
      setError('Aguarde a operacao atual terminar.');
      return;
    }

    setStage('import');
    setBusy(true);
    setMessage('Iniciando extracao do arquivo...');
    setError('');

    try {
      if (file.size > 20 * 1024 * 1024) {
        throw new Error('Arquivo acima de 20 MB.');
      }

      let raw: string;

      if (file.name.toLowerCase().endsWith('.pdf')) {
        raw = await extractEdictPdfText(
          file,
          (_, status) => setMessage(status)
        );
      } else if (file.name.toLowerCase().endsWith('.txt')) {
        raw = await file.text();
      } else {
        throw new Error('Selecione PDF ou TXT.');
      }

      if (!raw.trim()) {
        throw new Error('Arquivo sem texto extraível.');
      }

      if (remoteLock.current) {
        throw new Error(
          'Sincronizacao concorrente. Tente importar novamente.'
        );
      }

      // EDT28_IMPORT_CONFERENCE_V1
      if (raw.replace(/^\uFEFF/, '').startsWith('LEX STUDIUM - CONFERENCIA DO EDITAL')) {
        const match = raw.match(/DADOS COMPLETOS DOS TOPICOS - JSON\s*=+\s*([\s\S]*?)\s*FIM DO RELATORIO\s*$/);
        if (!match) throw new Error('Exportacao incompleta.');
        const topics = JSON.parse(match[1]) as Topic[];
        const count = Number(raw.match(/^TOTAL DE TOPICOS: (\d+)/m)?.[1]);
        if (!Array.isArray(topics) || !topics.length || topics.length !== count ||
          !topics.every(t => t && typeof t.id === 'string' && t.id && typeof t.subject === 'string' && t.subject.trim() && typeof t.title === 'string' && t.title.trim() && typeof t.done === 'boolean')) throw new Error('Topicos invalidos.');
        const ids = new Map(topics.map(t => [t.id, t]));
        if (ids.size !== topics.length) throw new Error('IDs duplicados.');
        for (const t of topics) {
          const seen = new Set([t.id]);
          let parent = t.parentId;
          while (parent) {
            const p = ids.get(parent);
            if (!p || seen.has(parent) || p.subject !== t.subject) throw new Error('Hierarquia invalida.');
            seen.add(parent);
            parent = p.parentId;
          }
        }
        const field = (label: string) => {
          const value = raw.split(/\r?\n/).find(line => line.startsWith(label + ': '))?.slice(label.length + 2).trim();
          return value === 'Nao informado' ? undefined : value;
        };
        const program = raw.match(/CONTEUDO PROGRAMATICO ORIGINAL\s*=+\s*([\s\S]*?)\s*=+\s*DADOS COMPLETOS DOS TOPICOS - JSON/);
        if (!program || !field('Nome')) throw new Error('Metadados incompletos.');
        if (edict.name || edict.raw || edict.topics.length) preserveLocalSnapshot(edict);
        const next: Edict = { ...empty, name: field('Nome')!, source: field('Fonte') || file.name,
          raw: program[1], institution: field('Instituicao'), examBoard: field('Banca'),
          positionName: field('Cargo'), examDate: field('Data da prova'), publicationDate: field('Publicacao'),
          sourceUrl: field('URL oficial'), topics };
        localStorage.setItem(key + ':draft-v1', JSON.stringify(next));
        setRevisionProposal(null);
        markSyncPending(false);
        update(next);
        setStage('preview');
        setMessage('Exportacao recuperada localmente. Confira antes de sincronizar.');
        return;
      }
      setRevisionProposal(null);
      const identified = extractContestData(raw);

      const unique = (values: string[]) =>
        values.length === 1 ? values[0] : undefined;

      update({
        ...edict,
        source: file.name,
        raw,
        institution: unique(identified.institutions),
        examBoard: unique(identified.boards),
        positionName: unique(identified.positions),
        examDate: unique(identified.examDates),
        publicationDate: unique(identified.publicationDates)
      });
      setStage('import');
      setMessage('Texto extraído. Confira o conteúdo.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function verticalize() {
    if (remoteLock.current || busy || remoteBusy) {
      setError('Aguarde a operacao atual terminar.');
      return;
    }

    setStage('import');
    setError('');
    setMessage('');

    try {
      setBusy(true);
      setMessage('Interpretando a retificacao...');
      await verticalizeContent();
    } catch (e) {
      setStage('import');
      setError(
        'Falha ao gerar edital: ' +
        (e instanceof Error ? e.message : String(e))
      );
      setMessage('');
    } finally {
      setBusy(false);
    }
  }

  // EDT36A4C_NEW_IMPORT
  // EDT36A16_LOCAL_PREVIEW
  const [localPreview, setLocalPreview] = useState<Topic[] | null>(null);

  function generateLocalPreview() {
    if (busy || remoteBusy || remoteLock.current) return;

    setError('');
    setMessage('');
    setLocalPreview(null);

    try {
      if (!edict.raw.trim()) {
        throw new Error('Selecione um documento primeiro.');
      }

      const topics = parseTopics(edict.raw);

      if (!topics.length) {
        throw new Error(
          'Nenhum topico identificado pelo processamento local.'
        );
      }

      setLocalPreview(topics);

    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : String(error)
      );
    }
  }

  useEffect(() => {
    setLocalPreview(null);
  }, [edict.raw]);

  async function generateIndependentEdict() {

    if (busy || remoteBusy || remoteLock.current) {
      setError('Aguarde a operacao atual terminar.');
      return;
    }

    if (!edict.raw.trim()) {
      setError('Importe ou cole o conteudo programatico.');
      return;
    }

    try {

      setBusy(true);
      setError('');
      setMessage('Interpretando o conteudo programatico...');

      let localTopics: Topic[] = [];

      try {
        localTopics = parseTopics(edict.raw);
      } catch {
        // A falha local nao impede a tentativa por IA.
      }

      const analysis = await analyzeEdictWithAI(
        edict.raw,
        localTopics
      );

      if (remoteLock.current) {
        throw new Error(
          'Sincronizacao concorrente. Tente novamente.'
        );
      }

      const topics: Topic[] = analysis.topics;

      if (!topics.length) {
        throw new Error('Nenhum topico identificado.');
      }

      preserveLocalSnapshot(edict);

      const next: Edict = {
        ...empty,
        name: edict.source
          ? edict.source.replace(/(?:\.pdf|\.txt)+$/gi, '')
          : 'Novo edital',
        source: edict.source,
        raw: edict.raw,
        institution: edict.institution,
        examBoard: edict.examBoard,
        positionName: edict.positionName,
        examDate: edict.examDate,
        publicationDate: edict.publicationDate,
        sourceUrl: edict.sourceUrl,
        topics
      };

      setRevisionProposal(null);
      update(next);
      markSyncPending(false);
      setEditing(null);
      setCollapsed([]);
      setSearch('');
      setFilter('all');
      setError('');
      setStage('preview');

      setMessage(
        'Novo edital gerado via ' + analysis.provider + ': ' +
        topics.length +
        ' topicos. Confira antes de confirmar.'
      );

      console.info('[EDT36A4C]', {
        topics: topics.length,
        subjects: Array.from(
          new Set(topics.map(topic => topic.subject))
        )
      });

    } catch (e) {
      // EDT36A6A_CLEAR_PROCESSING_V1
      setMessage('');

      setError(
        e instanceof Error ? e.message : String(e)
      );

      setStage('import');

    } finally {
      setBusy(false);
    }
  }

  async function verticalizeContent() {
    if (!edict.raw.trim()) {
      setError('Importe ou cole o conteúdo programático.');
      return;
    }

    // EDT36A14_AI_REVISION
    let local: Topic[] = [];

    try {
      local = parseTopics(edict.raw);
    } catch {
      // A IA validara a fonte.
    }

    const analysis = await analyzeEdictWithAI(
      edict.raw,
      local
    );

    if (remoteLock.current) {
      throw new Error('Sincronizacao concorrente.');
    }

    const incoming = analysis.topics;

    if (edict.topics.length) {

      const oldKeys = new Set(
        edict.topics.map(topic =>
          normalize(topic.subject)
        )
      );

      const sharedSubjects = incoming.some(topic =>
        oldKeys.has(normalize(topic.subject))
      );

      if (!sharedSubjects) {
        setError(
          'O conteudo nao corresponde as materias do edital ativo. ' +
          'Use Novo edital para importar outro concurso.'
        );
        return;
      }
    }

    console.info('[EDT36A4B]', {
      topics: incoming.length,
      subjects: Array.from(
        new Set(incoming.map(topic => topic.subject))
      )
    });

    if (!incoming.length) {
      setError('Nenhum tópico identificado.');
      return;
    }

    const topics = preserveProgress(incoming, edict.topics);

    const removed = edict.topics.filter(
      old => !topics.some(t => t.id === old.id)
    );

    // EDT_REVISION_PRESERVE_V1
    if (edict.topics.length) {
      const previousIds = new Set(edict.topics.map(t => t.id));

      setRevisionProposal({
        base: edict,
        topics: [...topics, ...removed],
        added: topics.filter(t => !previousIds.has(t.id)).length,
        retained: topics.filter(t => previousIds.has(t.id)).length,
        absent: removed
      });

      setError('');
      setMessage('Confira a proposta de atualização.');
      setStage('preview');
      return;
    }

    update({ ...edict, topics });
    setError('');
    setEditing(null);
    setStage('preview');
    setMessage('Prévia gerada. Confira a classificação.');
  }

  function editTopic(id: string, patch: Partial<Topic>) {
    update({
      ...edict,
      topics: edict.topics.map(t =>
        t.id === id ? { ...t, ...patch } : t
      )
    });
  }

  // EDT36A13_HIERARCHY
  function markTopic(topic: Topic) {
    if (remoteLock.current) return;

    const selected = new Set([topic.id]);

    let changed = true;

    while (changed) {
      changed = false;

      for (const item of edict.topics) {
        if (
          item.parentId &&
          selected.has(item.parentId) &&
          !selected.has(item.id)
        ) {
          selected.add(item.id);
          changed = true;
        }
      }
    }

    const nextTopics = edict.topics.map(t =>
      selected.has(t.id)
        ? { ...t, done: !topic.done }
        : { ...t }
    );

    for (let pass = 0; pass < nextTopics.length; pass++) {
      let updated = false;

      for (const item of nextTopics) {
        const children = nextTopics.filter(
          t => t.parentId === item.id
        );

        if (
          children.length &&
          item.done !== children.every(t => t.done)
        ) {
          item.done = children.every(t => t.done);
          updated = true;
        }
      }

      if (!updated) break;
    }

    const next = { ...edict, topics: nextTopics };

    update(next);

    if (stage === 'tracking') save(next);
  }

  function markActivity(topic: Topic, activity: Activity) {
    if (remoteLock.current) return;
    const next = {
      ...edict,
      topics: edict.topics.map(t =>
        t.id === topic.id
          ? {
              ...t,
              activities: {
                ...t.activities,
                [activity]: !t.activities?.[activity]
              }
            }
          : t
      )
    };

    update(next);

    if (stage === 'tracking') save(next);
  }

  function addTopic(subject = '', parentId?: string) {
    const id = crypto.randomUUID();

    update({
      ...edict,
      topics: [
        ...edict.topics,
        { id, subject, title: '', done: false, parentId }
      ]
    });

    setEditing(id);
    setFilter('all');
    setSearch('');
    setCollapsed([]);
    setStage('preview');
  }

  function removeTopic(topic: Topic) {
    if (edict.topics.some(t => t.parentId === topic.id)) {
      setError('Este tópico possui subtópicos. Reorganize-os primeiro.');
      return;
    }

    if (edict.remoteId) {
      setError(
        'A remoção de tópicos sincronizados está bloqueada ' +
        'para preservar o histórico.'
      );
      return;
    }

    confirmInline(
      'Remover este tópico e suas marcações?',
      () => {
        update({
          ...edict,
          topics: edict.topics.filter(
            t => t.id !== topic.id
          )
        });
        setEditing(null);
      }
    );
  }

  // EDT_AUTO_SYNC_V1
  useEffect(() => {
    if (
      !syncPending ||
      !edict.remoteId ||
      dirty ||
      busy ||
      remoteBusy ||
      confirmation ||
      initial.error ||
      error
    ) return;

    const timer = window.setTimeout(() => {
      void synchronizeEdict();
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [
    syncPending,
    edict,
    dirty,
    busy,
    remoteBusy,
    confirmation,
    error
  ]);

  const academic = useMemo(() => {
    function readText(value: unknown, names: string[]) {
      if (!value || typeof value !== 'object') return '';

      for (const name of names) {
        const item = Reflect.get(value, name);
        if (typeof item === 'string' && item.trim()) {
          return item;
        }
      }

      return '';
    }

    const bySubject = new Map<string, Question[]>();

    for (const question of questions) {
      const subject = normalize(readText(
        question, ['subject', 'subjectName', 'subject_name', 'materia']
      ));

      if (!subject) continue;

      const existing = bySubject.get(subject) || [];
      existing.push(question);
      bySubject.set(subject, existing);
    }

    const byQuestion = new Map<
      string,
      { total: number; correct: number }
    >();

    for (const attempt of attempts) {
      const id = readText(
        attempt, ['questionId', 'question_id']
      );

      if (!id) continue;

      const correct =
        Reflect.get(attempt, 'isCorrect') ??
        Reflect.get(attempt, 'is_correct');

      if (typeof correct !== 'boolean') continue;

      const value = byQuestion.get(id) || {
        total: 0, correct: 0
      };

      value.total++;
      if (correct) value.correct++;
      byQuestion.set(id, value);
    }

    const subjects = Array.from(
      new Set(edict.topics.map(t => t.subject))
    );

    return subjects.map(subject => {
      const pool = bySubject.get(normalize(subject)) || [];
      let answered = 0;
      let totalAttempts = 0;
      let correct = 0;
      let due = 0;

      for (const question of pool) {
        const result = byQuestion.get(question.id);

        if (result) {
          answered++;
          totalAttempts += result.total;
          correct += result.correct;
        }

        const progress = progressMap[question.id];

        if (progress) {
          const next =
            Reflect.get(progress, 'nextReview') ??
            Reflect.get(progress, 'next_review');

          if (
            typeof next === 'number' &&
            next > 0 &&
            next <= Date.now()
          ) due++;
        }
      }

      return {
        subject,
        pool,
        answered,
        totalAttempts,
        correct,
        due
      };
    });
  }, [edict.topics, questions, attempts, progressMap]);

  // EDT_DIRECTED_V1
  function exactLabel(value: unknown) {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('pt-BR')
      .replace(/^\s*\d+(?:\.\d+)*[.)]?\s+/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function fieldText(value: object, names: string[]) {
    for (const name of names) {
      const result = Reflect.get(value, name);
      if (typeof result === 'string' && result.trim()) {
        return result;
      }
    }
    return '';
  }

  function dueQuestions(pool: Question[]) {
    return pool.filter(question => {
      const progress = progressMap[question.id];
      if (!progress) return false;

      const next =
        Reflect.get(progress, 'nextReview') ??
        Reflect.get(progress, 'next_review');

      return typeof next === 'number' &&
        next > 0 && next <= Date.now();
    });
  }

  const directedTopics = useMemo(() => {
    const result = new Map<string, Question[]>();

    for (const topic of edict.topics) {
      const subject = exactLabel(topic.subject);
      const title = exactLabel(topic.title);

      const pool = questions.filter(question => {
        const questionSubject = exactLabel(
          fieldText(question, ['subject', 'subject_name', 'materia'])
        );

        if (!subject || !title || subject !== questionSubject) {
          return false;
        }

        return ['topic', 'subtopic', 'tema', 'subtema']
          .some(name => exactLabel(
            Reflect.get(question, name)
          ) === title);
      });

      result.set(topic.id, pool);
    }

    return result;
  }, [edict.topics, questions]);

  const directedLaws = useMemo(() => {
    const result = new Map<string, LawArticleItem[]>();

    for (const topic of edict.topics) {
      const subject = exactLabel(topic.subject);
      const title = exactLabel(topic.title);

      result.set(topic.id, lawArticles.filter(article => {
        if (
          Reflect.get(article, 'is_revoked') === true ||
          Reflect.get(article, 'revoked') === true
        ) return false;

        if (!subject || !title) return false;

        const articleSubject = exactLabel(
          fieldText(article, ['materia', 'subject'])
        );

        if (subject !== articleSubject) return false;

        return ['tema', 'subtema', 'topic', 'subtopic']
          .some(name => exactLabel(
            Reflect.get(article, name)
          ) === title);
      }));
    }

    return result;
  }, [edict.topics, lawArticles]);


  const [lawTopic, setLawTopic] = useState<string | null>(null);

  const planningKey = JSON.stringify([
    'decorei-edict-planning-v1',
    userId,
    edict.remoteId || 'local',
    edict.remoteId ? '' : edict.name
  ]);

  type Planning = {
    minutes: string;
    weights: Record<string, string>;
    weightSources?: Record<string, string>;
  };

  const [planningDraft, setPlanningDraft] = useState<{
    key: string;
    value: Planning;
  } | null>(null);

  const [planningMessage, setPlanningMessage] = useState('');

  function readPlanning(): Planning {
    try {
      const raw = localStorage.getItem(planningKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          typeof parsed.minutes === 'string' &&
          parsed.weights &&
          typeof parsed.weights === 'object'
        ) return parsed;
      }
    } catch {
      // Configuracao invalida nao substitui o edital.
    }

    return { minutes: '', weights: {} };
  }

  const planning = planningDraft?.key === planningKey
    ? planningDraft.value
    : readPlanning();

  // EDT_AUTO_PLAN_SAVE_V1
  const [pendingPlanKey, setPendingPlanKey] =
    useState<string | null>(null);

  const planEditVersion = useRef(0);
  const planWriteLock = useRef(false);

  function markPlanChanged() {
    planEditVersion.current++;
    setPendingPlanKey(planningKey);
  }

  function changePlanning(next: Planning) {
    markPlanChanged();
    setPlanningDraft({ key: planningKey, value: next });
    setPlanningMessage('');
  }

  function savePlanning() {
    const minutes = Number(planning.minutes);

    if (
      !planning.minutes.trim() ||
      !Number.isInteger(minutes) ||
      minutes <= 0 || minutes > 1440
    ) {
      setPlanningMessage('Informe uma disponibilidade válida.');
      return;
    }

    for (const value of Object.values(planning.weights)) {
      if (
        value !== '' &&
        (!Number.isFinite(Number(value)) || Number(value) < 0)
      ) {
        setPlanningMessage('Confira os pesos informados.');
        return;
      }
    }

    try {
      localStorage.setItem(planningKey, JSON.stringify(planning));
              // EDT28_REMOTE_MANUAL_SAVE_V1
        markPlanChanged();

        if (!edict.remoteId) {
          setPlanningMessage(
            'Salvo localmente. Sincronize primeiro o edital.'
          );
        } else if (dirty || remoteBusy || syncPending) {
          setPlanningMessage(
            'Salvo localmente. Aguardando sincronização do edital.'
          );
        } else if (!weeklyValid) {
          setPlanningMessage(
            'Salvo localmente. Preencha os sete dias da semana, usando zero nos dias de descanso.'
          );
        } else if (!currentRemotePlan?.loaded) {
          setPlanningMessage(
            'Salvo localmente. Consultando configuração remota.'
          );
          if (!currentRemotePlan?.busy) {
            void loadRemotePlanning();
          }
        } else {
          setPlanningMessage(
            'Salvo localmente. Sincronização remota solicitada.'
          );
        }
    } catch {
      setPlanningMessage('Não foi possível salvar o planejamento.');
    }
  }

  // EDT_EXPLICIT_WEIGHTS_V1
  const extractedWeights = useMemo(() => {
    const result: Record<string, number> = {};

    const raw = String(
      Reflect.get(edict, 'raw') || ''
    );

    const lines = raw.split(/\r?\n/);

    const subjects = Array.from(
      new Set(edict.topics.map(topic => topic.subject))
    );

    for (const subject of subjects) {
      const escaped = exactLabel(subject).replace(
        /[.*+?^${}()|[\]\\]/g,
        '\\$&'
      );

      if (!escaped) continue;

      const pattern = new RegExp(
        '^' + escaped +
        '\\s*[:–—-]\\s*' +
        '(\\d+(?:[,.]\\d+)?)\\s*pontos?\\s*\\.?$',
        'i'
      );

      const values = new Set<number>();

      for (const line of lines) {
        const match = exactLabel(line).match(pattern);

        if (!match) continue;

        const value = Number(
          match[1].replace(',', '.')
        );

        if (Number.isFinite(value) && value >= 0) {
          values.add(value);
        }
      }

      if (values.size === 1) {
        result[subject] = Array.from(values)[0];
      }
    }

    return result;
  }, [edict]);

  // EDT28_INTEGRATED_PLANNING_V1
  // Explicit opt-in: question counts are planning weights, not scores.
  const groupWeights = useMemo(() => {
    const result: Record<string, number> = {};
    const groups = new Map<string, number>();
    for (const entry of contestData.distribution) {
      const split = entry.lastIndexOf(':');
      const label = normalize(entry.slice(0, split));
      const count = Number(entry.slice(split + 1));
      if (!Number.isInteger(count) || count <= 0 || groups.has(label)) return null;
      groups.set(label, count);
    }
    const legal = ['direito penal', 'direito processual penal',
      'direito processual civil', 'direito constitucional',
      'direito administrativo', 'legislacao interna'];
    const law = groups.get('conhecimentos em direito');
    const names = academic.map(item => normalize(item.subject));
    const lawMembers = names.filter(name => legal.includes(name));
    if (law !== undefined && lawMembers.length !== legal.length) return null;
    const used = new Set<string>();
    for (const item of academic) {
      const name = normalize(item.subject);
      const group = law !== undefined && legal.includes(name)
        ? 'conhecimentos em direito' : name;
      const count = groups.get(group);
      if (count === undefined) return null;
      result[item.subject] = group === 'conhecimentos em direito'
        ? count / lawMembers.length : count;
      used.add(group);
    }
    if (used.size !== groups.size || !used.size) return null;
    return result;
  }, [academic, contestData.distribution]);

  const priorities = academic.map(item => {
    const parentIds = new Set(edict.topics.map(t => t.parentId));
    const topics = edict.topics.filter(t =>
      t.subject === item.subject && !parentIds.has(t.id));
    const pending = topics.filter(t => !t.done).length;
    const gap = topics.length ? pending / topics.length : 0;

    // EDT35: reduzir a influência de amostras pequenas sem inventar tentativas.
    const errorRate = item.totalAttempts
      ? Math.max(0, Math.min(1, 1 - item.correct / item.totalAttempts)) * Math.min(1, item.totalAttempts / 5)
      : 0;

    const reviewRate = item.pool.length
      ? dueQuestions(item.pool).length / item.pool.length
      : 0;

    // EDT28_CONFIRMED_WEIGHTS
    const extracted = extractedWeights[item.subject];

    const confirmedScore = confirmedScores[item.subject];

    const confirmedWeight =
      confirmedScore && validScore({
        ...emptyScore,
        ...confirmedScore
      })
        ? scoreMaximum({
            ...emptyScore,
            ...confirmedScore
          })
        : undefined;

    const rawWeight = planning.weights[item.subject] ??
      (confirmedWeight !== undefined
        ? String(confirmedWeight)
        : extracted !== undefined
          ? String(extracted)
          : '');
    const weight = Number(rawWeight);

    return {
      subject: item.subject,
      weight,
      rawWeight,
      pending,
      review: dueQuestions(item.pool).length,
      score: Math.max(0.05, gap + errorRate + reviewRate),
      pool: item.pool
    };
  });

  const completeWeights = priorities.length > 0 &&
    priorities.every(item =>
      item.rawWeight.trim() !== '' &&
      Number.isFinite(item.weight) &&
      item.weight >= 0
    ) &&
    priorities.some(item => item.weight > 0);

  const ranked = priorities.map(item => ({
    ...item,
    priority: item.score * (completeWeights ? item.weight : 1)
  })).sort((a, b) => b.priority - a.priority);

  // EDT_AUTOMATIC_PLAN_V1
  const weekLabels = [
    'Domingo', 'Segunda', 'Terça', 'Quarta',
    'Quinta', 'Sexta', 'Sábado'
  ];

  const calendarKey = planningKey + ':weekly';

  const [weeklyDraft, setWeeklyDraft] = useState<{
    key: string;
    values: string[];
  } | null>(null);

  const [calendarMessage, setCalendarMessage] = useState('');
  const [edictView, setEdictView] = useState<'overview'|'planning'|'calendar'|'settings'>('overview');
  const [calendarMode, setCalendarMode] = useState<'month'|'week'|'day'>('month');
  const [selectedDate, setSelectedDate] = useState(() => localDateKey(new Date()));

  function loadWeekly(): string[] {
    try {
      const saved = JSON.parse(
        localStorage.getItem(calendarKey) || 'null'
      );

      if (
        Array.isArray(saved) &&
        saved.length === 7 &&
        saved.every(v => typeof v === 'string')
      ) return saved;
    } catch {
      // Nenhuma disponibilidade presumida.
    }

    return Array(7).fill('');
  }

  const weekly = weeklyDraft?.key === calendarKey
    ? weeklyDraft.values
    : loadWeekly();

  function setWeekDay(index: number, value: string) {
    markPlanChanged();
    const next = [...weekly];
    next[index] = value;

    setWeeklyDraft({
      key: calendarKey,
      values: next
    });

    setCalendarMessage('');
  }

  const weeklyValid = weekly.every(value =>
    value.trim() !== '' &&
    Number.isInteger(Number(value)) &&
    Number(value) >= 0 &&
    Number(value) <= 1440
  );

  const weeklyTotal = weeklyValid
    ? weekly.reduce((sum, value) => sum + Number(value), 0)
    : 0;

  function saveWeekly() {
    if (!weeklyValid) {
      setCalendarMessage(
        'Informe os minutos de cada dia. Use zero nos dias de descanso.'
      );
      return;
    }

    try {
      localStorage.setItem(
        calendarKey,
        JSON.stringify(weekly)
      );

      markPlanChanged(); setCalendarMessage('Disponibilidade salva neste dispositivo.');
    } catch {
      setCalendarMessage('Não foi possível salvar a disponibilidade.');
    }
  }

  function localDateKey(date: Date) {
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0')
    ].join('-');
  }

  const today = new Date();
  today.setHours(12, 0, 0, 0);

  const exam = /^\d{4}-\d{2}-\d{2}$/.test(edict.examDate || '')
    ? new Date(edict.examDate + 'T12:00:00')
    : null;

  const examValid = exam !== null &&
    Number.isFinite(exam.getTime()) &&
    localDateKey(exam) === edict.examDate &&
    exam.getTime() > today.getTime();

  const calendarPriorities = ranked.map(item => {
    const subjectTopics = edict.topics.filter(
      topic => topic.subject === item.subject
    );

    const parentIds = new Set(edict.topics.map(topic => topic.parentId));
    const pending = subjectTopics.filter(topic => !topic.done && !parentIds.has(topic.id));

    const nextTopic = pending[0] || null;

    return {
      ...item,
      nextTopic,
      remainingTopics: pending.length,
      priority: item.priority
    };
  }).filter(item => item.priority > 0);

  // EDT28_TASK_IDENTITY_V1
  type CalendarTask = {
    id: string;
    subject: string;
    minutes: number;
    recoveryMinutes?: number;
    activity: string;
    pool: Question[];
    reviewPool: Question[];
  };

  type CalendarDay = {
    date: string;
    minutes: number;
    tasks: CalendarTask[];
  };

  // EDT_ACTIVITY_HISTORY_V1

  type ExternalActivity = {
    id: string;
    topic_id: string | null;
    activity_date: string;
    activity_type: string;
    completed_minutes: number;
    metadata?: unknown;
    status: string;
    origin: string;
  };

  const [activityHistory, setActivityHistory] = useState<{
    key: string;
    rows: ExternalActivity[];
    loaded: boolean;
    message: string;
  } | null>(null);

  const [externalMinutes, setExternalMinutes] = useState('');
  const [linkedTask, setLinkedTask] = useState<{key:string; id:string; subject:string; date:string; minutes:number} | null>(null);
  const [externalTopic, setExternalTopic] = useState('');
  const [externalType, setExternalType] = useState('theory');
  const [externalBusy, setExternalBusy] = useState(false);
  const [externalMessage, setExternalMessage] = useState('');

  const activityLock = useRef(false);
  const activityRequest = useRef(0);

  const activityKey = JSON.stringify([
    userId,
    edict.remoteId || ''
  ]);

  const currentActivities =
    activityHistory?.key === activityKey
      ? activityHistory
      : null;

  const activityRows = currentActivities?.rows || [];

  const activityLabels: Record<string, string> = {
    theory: 'Teoria',
    questions: 'Questões',
    review: 'Revisão',
    law: 'Lei Seca',
    simulation: 'Simulado'
  };

  async function loadActivityHistory() {
    const id = edict.remoteId;
    const requestKey = activityKey;
    const request = ++activityRequest.current;

    if (!id) return;

    try {
      const rows: ExternalActivity[] = [];
      const pageSize = 500;

      for (let offset = 0; offset < 10000; offset += pageSize) {
        const { data, error } = await planningClient
          .from('edict_planning_activity')
          .select('id,topic_id,activity_date,activity_type,completed_minutes,status,origin,metadata')
          .eq('user_id', userId)
          .eq('edict_id', id)
          .order('activity_date', { ascending: false })
          .order('id')
          .range(offset, offset + pageSize - 1);

        if (request !== activityRequest.current) return;
        if (error) throw error;

        rows.push(...(data || []));

        if (!data || data.length < pageSize) break;

        if (offset + pageSize >= 10000) {
          throw new Error('Limite de histórico atingido.');
        }
      }

      if (request !== activityRequest.current) return;

      setActivityHistory({
        key: requestKey,
        rows,
        loaded: true,
        message: ''
      });
    } catch (error) {
      if (request !== activityRequest.current) return;

      setActivityHistory(previous => ({
        key: requestKey,
        rows: previous?.key === requestKey ? previous.rows : [],
        loaded: false,
        message: 'Não foi possível consultar o histórico. Última cópia preservada.'
      }));
    }
  }

  useEffect(() => {
    setExternalMinutes('');
    setLinkedTask(null);
    setExternalTopic('');
    setExternalMessage('');

    if (edict.remoteId) {
      void loadActivityHistory();
    }

    return () => {
      activityRequest.current++;
    };
  }, [activityKey]);

  // EDT28_PRECISE_TIME_V1
  function activitySeconds(row: ExternalActivity): number {
    const metadata = row.metadata as
      { elapsed_seconds?: unknown } | null | undefined;

    if (
      row.origin === 'automatic' &&
      typeof metadata?.elapsed_seconds === 'number' &&
      Number.isFinite(metadata.elapsed_seconds)
    ) {
      return Math.max(0, metadata.elapsed_seconds);
    }

    return Math.max(
      0, Number(row.completed_minutes) || 0
    ) * 60;
  }

  function activityMinutes(row: ExternalActivity): number {
    return activitySeconds(row) / 60;
  }

  function formatActivityTime(seconds: number): string {
    const total = Math.max(0, Math.floor(seconds + 1e-7));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const rest = total % 60;

    return [
      hours > 0 ? `${hours} h` : '',
      `${minutes} min`,
      `${rest} s`
    ].filter(Boolean).join(' ');
  }

  const completedToday = activityRows
    .filter(row =>
      row.activity_date === localDateKey(today) &&
      ['completed', 'partial'].includes(row.status)
    )
    .reduce(
      (sum, row) => sum + activityMinutes(row),
      0
    );

  async function registerExternalActivity() {
    const id = edict.remoteId;
    const requestKey = activityKey;
    const minutes = Number(externalMinutes);

    if (
      !id ||
      activityLock.current ||
      dirty || remoteBusy || syncPending ||
      !currentActivities?.loaded
    ) return;

    if (
      !externalMinutes.trim() ||
      !Number.isInteger(minutes) ||
      minutes <= 0 ||
      minutes > 1440 ||
      completedToday + minutes > 1440
    ) {
      setExternalMessage('Confira o tempo realizado.');
      return;
    }

    if (
      externalTopic &&
      !edict.topics.some(t => t.id === externalTopic)
    ) {
      setExternalMessage('Tópico inválido.');
      return;
    }

    if (!activityLabels[externalType]) {
      setExternalMessage('Atividade inválida.');
      return;
    }

    const link = linkedTask?.key === requestKey ? linkedTask : null;
    if (link && (link.date !== localDateKey(today) || !externalTopic || !edict.topics.some(t => t.id === externalTopic && t.subject === link.subject))) {
      setExternalMessage('Selecione um tópico da matéria da sessão planejada de hoje.');
      return;
    }
    const pendingKey = requestKey + ':external-pending';

    const payload = {
      user_id: userId,
      edict_id: id,
      topic_id: externalTopic || null,
      activity_date: localDateKey(today),
      activity_type: externalType,
      planned_minutes: 0,
      completed_minutes: minutes,
      status: 'completed',
      origin: 'external',
      metadata: { declared_manually: true, ...(link ? { planned_task_id: link.id, planned_task_date: link.date, planned_task_subject: link.subject, planned_task_minutes: link.minutes } : {}) }
    };

    let operationId: string;

    try {
      const pending = JSON.parse(
        localStorage.getItem(pendingKey) || 'null'
      );

      const fingerprint = JSON.stringify(payload);

      if (pending && pending.fingerprint !== fingerprint) {
        setExternalMessage(
          'Existe uma gravação anterior não confirmada. Confira o histórico antes de registrar outra atividade.'
        );
        return;
      }

      operationId = pending?.id || crypto.randomUUID();

      localStorage.setItem(
        pendingKey,
        JSON.stringify({
          id: operationId,
          fingerprint
        })
      );
    } catch {
      setExternalMessage('Não foi possível proteger a gravação local.');
      return;
    }

    activityLock.current = true;
    setExternalBusy(true);
    setExternalMessage('');

    try {
      const existing = await planningClient
        .from('edict_planning_activity')
        .select('id')
        .eq('user_id', userId)
        .eq('edict_id', id)
        .eq('id', operationId)
        .maybeSingle();

      if (existing.error) throw existing.error;

      if (!existing.data) {
        const { error } = await planningClient
          .from('edict_planning_activity')
          .insert({
            id: operationId,
            ...payload
          });

        if (error) throw error;
      }

      localStorage.removeItem(pendingKey);

      if (activePlanningKey.current === planningKey) {
        setExternalMinutes('');
        setLinkedTask(null);
        setExternalMessage('Atividade registrada.');
        await loadActivityHistory();
      }
    } catch {
      if (activePlanningKey.current === planningKey) {
        setExternalMessage(
          'Gravação não confirmada. Repita com os mesmos valores para evitar duplicidade.'
        );
      }
    } finally {
      activityLock.current = false;
      setExternalBusy(false);
    }
  }

  // EDT_INTERNAL_ACTIVITY_V1
  type InternalActivitySummary = {
    key: string;
    attempts: number;
    questions: number;
    correct: number;
    incorrect: number;
    seconds: number;
    missingDuration: number;
    loaded: boolean;
    message: string;
  };

  const internalDay = localDateKey(today);

  const internalKey = JSON.stringify([
    userId,
    edict.remoteId || '',
    internalDay
  ]);

  const [internalActivity, setInternalActivity] =
    useState<InternalActivitySummary | null>(null);

  const [internalRefresh, setInternalRefresh] =
    useState(0);

  const internalRequest = useRef(0);
  // EDT28_EXACT_LINK_UI_V1
  type ExactLinkCandidate = {
    question_id: string;
    topic_id: string;
    title: string;
    subject_name: string;
  };

  const [linkBusy, setLinkBusy] = useState(false);
  const [linkMessage, setLinkMessage] = useState('');
  const [linkPreview, setLinkPreview] = useState<{
    edictId: string;
    rows: ExactLinkCandidate[];
  } | null>(null);

  const linkLock = useRef(false);

  async function runExactLinks(apply: boolean) {
    const id = edict.remoteId;

    if (!id || dirty || remoteBusy || syncPending ||
        linkLock.current) return;

    if (apply) {
      if (linkPreview?.edictId !== id ||
          !linkPreview.rows.length) return;

      if (!await uiConfirm(
        'Confirmar a vinculação das correspondências exatas?'
      )) return;
    }

    linkLock.current = true;
    setLinkBusy(true);
    setLinkMessage('Processando correspondências...');

    try {
      const { data, error } = await planningClient.rpc(
        'decorei_link_exact_topics_v1',
        {
          p_edict_id: id,
          p_apply: apply
        }
      );

      if (error) throw new Error(error.message);

      if (!data?.ok ||
          !Array.isArray(data.correspondencias)) {
        throw new Error('Resposta de vinculação inválida.');
      }

      if (apply) {
        setLinkPreview(null);
        setLinkMessage(
          `${Number(data.vinculos_inseridos)} vínculos gravados.`
          + ' Agora recupere o histórico.'
        );

        setInternalRefresh(value => value + 1);
      } else {
        setLinkPreview({
          edictId: id,
          rows: data.correspondencias
        });

        setLinkMessage(
          `${Number(data.candidatos)} correspondências exatas encontradas.`
        );
      }
    } catch (error) {
      setLinkMessage(
        error instanceof Error
          ? error.message
          : 'Falha na vinculação.'
      );
    } finally {
      linkLock.current = false;
      setLinkBusy(false);
    }
  }

  async function recoverLinkedHistory() {
    const id = edict.remoteId;

    if (!id || dirty || remoteBusy || syncPending ||
        linkLock.current) return;

    linkLock.current = true;
    setLinkBusy(true);
    setLinkMessage('Consultando sessões anteriores...');

    let processed = 0;

    try {
      const sessions = new Set<string>();
      const pageSize = 500;

      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await planningClient
          .from('question_time_logs')
          .select('session_id')
          .eq('user_id', userId)
          .order('id')
          .range(offset, offset + pageSize - 1);

        if (error) throw new Error(error.message);

        for (const row of data || []) {
          if (row.session_id) {
            sessions.add(String(row.session_id));
          }
        }

        if (!data || data.length < pageSize) break;
      }

      for (const sessionId of sessions) {
        const { data, error } = await planningClient.rpc(
          'decorei_sync_edict_session_v1',
          {
            p_edict_id: id,
            p_session_id: sessionId
          }
        );

        if (error) throw new Error(error.message);

        if (data?.ok === false) {
          throw new Error('Sincronização recusada pelo servidor.');
        }

        processed++;

        setLinkMessage(
          `Processando sessões: ${processed}/${sessions.size}`
        );
      }

      setLinkMessage(
        `${processed} sessões processadas. Confira o histórico.`
      );

      await loadActivityHistory();
      setInternalRefresh(value => value + 1);

    } catch (error) {
      setLinkMessage(
        `${processed} sessões processadas antes da interrupção. `
        + (error instanceof Error
          ? error.message
          : 'Falha na recuperação.')
        + ' É possível tentar novamente.'
      );
    } finally {
      linkLock.current = false;
      setLinkBusy(false);
    }
  }


  const currentInternal =
    internalActivity?.key === internalKey
      ? internalActivity
      : null;

  useEffect(() => {
    const id = edict.remoteId;

    if (!id || dirty || remoteBusy || syncPending) {
      return;
    }

    const request = ++internalRequest.current;

    const start = new Date(
      internalDay + 'T00:00:00'
    );

    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    let cancelled = false;

    async function loadInternalActivity() {
      try {
        const { data, error } =
          await planningClient.rpc(
            'decorei_internal_activity_v1',
            {
              p_edict_id: id,
              p_start: start.toISOString(),
              p_end: end.toISOString()
            }
          );

        if (
          cancelled ||
          internalRequest.current !== request
        ) return;

        if (error) throw new Error(error.message);

        if (!data || data.edict_id !== id) {
          throw new Error('Resposta inválida.');
        }

        const values = [
          data.attempts,
          data.questions,
          data.correct,
          data.incorrect,
          data.response_seconds,
          data.missing_duration
        ].map(Number);

        if (values.some(value =>
          !Number.isFinite(value) || value < 0
        )) {
          throw new Error(
            'Indicadores internos inválidos.'
          );
        }

        if (
          values[1] > values[0] ||
          values[2] + values[3] > values[0] ||
          values[5] > values[0]
        ) {
          throw new Error(
            'Indicadores internos inconsistentes.'
          );
        }

        setInternalActivity({
          key: internalKey,
          attempts: values[0],
          questions: values[1],
          correct: values[2],
          incorrect: values[3],
          seconds: values[4],
          missingDuration: values[5],
          loaded: true,
          message: values[0] === 0
            ? 'Nenhuma tentativa vinculada a este edital foi encontrada hoje.'
            : `Atividades atualizadas: ${values[0]} tentativas encontradas.`
        });

      } catch (error) {
        if (
          cancelled ||
          internalRequest.current !== request
        ) return;

        setInternalActivity(previous => ({
          key: internalKey,
          attempts:
            previous?.key === internalKey
              ? previous.attempts : 0,
          questions:
            previous?.key === internalKey
              ? previous.questions : 0,
          correct:
            previous?.key === internalKey
              ? previous.correct : 0,
          incorrect:
            previous?.key === internalKey
              ? previous.incorrect : 0,
          seconds:
            previous?.key === internalKey
              ? previous.seconds : 0,
          missingDuration:
            previous?.key === internalKey
              ? previous.missingDuration : 0,
          loaded: false,
          message: error instanceof Error
            ? error.message
            : 'Falha na consulta das atividades.'
        }));
      }
    }

    const timer = window.setTimeout(
      loadInternalActivity, 500
    );

    return () => {
      cancelled = true;
      internalRequest.current++;
      window.clearTimeout(timer);
    };

  }, [
    internalKey,
    edict.remoteId,
    dirty,
    remoteBusy,
    syncPending,
    internalRefresh,
    attempts.length
  ]);

  // Atualizacao ao retornar para a janela.

  useEffect(() => {
    const refresh = () => {
      setInternalRefresh(value => value + 1);
    };

    const refreshAll = () => {
      refresh();
      void loadActivityHistory();
    };

    window.addEventListener('focus', refreshAll);
    window.addEventListener(
      'decorei:edict-activity-updated',
      refreshAll
    );

    return () => {
      window.removeEventListener('focus', refreshAll);
      window.removeEventListener(
        'decorei:edict-activity-updated',
        refreshAll
      );
    };
  }, [activityKey]);

  // O tempo registrado nas respostas nao representa
  // necessariamente a duracao integral da sessao.

  const internalMinutes = Math.min(
    1440,
    (currentInternal?.seconds || 0) / 60
  );

  const [includeInternalTime, setIncludeInternalTime] =
    useState(false);

  // EDT27_NO_DOUBLE_COUNT_V1
  const synchronizedToday = activityRows
    .filter(row =>
      row.activity_date === localDateKey(today) &&
      row.origin === 'automatic' &&
      ['completed', 'partial'].includes(row.status)
    )
    .reduce(
      (sum, row) =>
        sum + activityMinutes(row),
      0
    );

  // EDT32_PARTIAL_ACCOUNTING_V1
  const consumedInternalMinutes =
    includeInternalTime &&
    currentInternal?.loaded &&
    currentActivities?.loaded
      ? Math.max(
          0,
          internalMinutes - synchronizedToday
        )
      : 0;

  const consumedToday = Math.min(
    1440,
    completedToday + consumedInternalMinutes
  );

  const sessionKey = planningKey + ':session-preferences-v1';
  const [sessionDraft, setSessionDraft] = useState<{key:string; limit:number; durations:Record<string,number>; recoveryEnabled?:boolean} | null>(null);
  const sessionPrefs = useMemo(() => {
    if (sessionDraft?.key === sessionKey) return sessionDraft;
    try {
      const saved = JSON.parse(localStorage.getItem(sessionKey) || 'null');
      if (saved && Number.isInteger(saved.limit) && saved.limit >= 1 && saved.limit <= 20 && saved.durations && typeof saved.durations === 'object') return {key:sessionKey, limit:saved.limit as number, durations:saved.durations as Record<string,number>, recoveryEnabled:typeof saved.recoveryEnabled === 'boolean' ? saved.recoveryEnabled : undefined};
    } catch { /* local storage unavailable */ }
    return {key:sessionKey, limit:3, durations:{} as Record<string,number>, recoveryEnabled:undefined as boolean | undefined};
  }, [sessionKey, sessionDraft]);
  function saveSessionPrefs(next: typeof sessionPrefs) {
    if (prefsSync.conflict || prefsSync.resolving || prefsSync.status.includes("recuperad")) { setCalendarMessage("Recarregue a página antes de editar as preferências recuperadas."); return; }
    try { localStorage.setItem(sessionKey, JSON.stringify({limit:next.limit,durations:next.durations,recoveryEnabled:next.recoveryEnabled})); setSessionDraft(next); markPlanChanged(); }
    catch { setCalendarMessage('Não foi possível salvar as preferências de sessões.'); }
  }
  const prefsSync = useEdictRemoteState(edict.remoteId, 'planning', sessionKey, 0, Boolean(edict.remoteId) && !dirty && !remoteBusy && !syncPending);
  const automaticCalendar: CalendarDay[] = [];

  if (weeklyValid && weeklyTotal > 0 && examValid && exam) {
    const cursor = new Date(today);

    const totalPriority = calendarPriorities.reduce(
      (sum, item) => sum + item.priority, 0
    );

    const allocated = new Map<string, number>();
    let cumulativeMinutes = 0;

    while (
      cursor < exam &&
      automaticCalendar.length < 730
    ) {
      const configuredCapacity = Number(weekly[cursor.getDay()]);

      // EDT28_ACTIVITY_CAPACITY
      const dateKey = localDateKey(cursor);

      const recordedMinutes = activityRows
        .filter(row =>
          row.activity_date === dateKey &&
          ['completed', 'partial'].includes(row.status)
        )
        .reduce(
          (sum, row) =>
            sum + activityMinutes(row),
          0
        );

      const capacity = Math.max(
        0,
        configuredCapacity -
          (dateKey === localDateKey(today)
            ? Math.ceil(consumedToday)
            : Math.ceil(recordedMinutes))
      );
      const tasks: CalendarTask[] = [];

      if (capacity > 0 && totalPriority > 0) {
        cumulativeMinutes += capacity;

        const distribution = new Map<string, number>();

        // Distribuição proporcional acumulada:
        // evita favorecer sempre a mesma matéria por arredondamento.
        // EDT_PLAN_PERFORMANCE_V1
        const shares = calendarPriorities.map(item => {
          const previous = allocated.get(item.subject) || 0;
          const target = cumulativeMinutes * item.priority / totalPriority;
          return {
            subject: item.subject,
            deficit: Math.max(0, target - previous)
          };
        });

        shares.sort((a,b) => b.deficit - a.deficit || a.subject.localeCompare(b.subject));
        shares.splice(Math.min(sessionPrefs.limit, capacity));

        let assigned = 0;
        const portions = shares.map(item => {
          const desired = Number(sessionPrefs.durations[item.subject]);
          const minutes = Number.isInteger(desired) && desired > 0 ? Math.min(desired, capacity - assigned) : 0;
          assigned += minutes;
          return {subject:item.subject, minutes, fraction:0, manual:Number.isInteger(desired) && desired > 0};
        });
        const automatic = portions.filter(item => !item.manual);
        const remaining = capacity - assigned;
        const autoDeficit = shares.filter(item => automatic.some(a => a.subject === item.subject)).reduce((sum,item)=>sum+item.deficit,0);
        for (const item of automatic) {
          const deficit = shares.find(x=>x.subject===item.subject)?.deficit || 0;
          const exact = remaining * (autoDeficit > 0 ? deficit / autoDeficit : 1 / automatic.length);
          item.minutes = Math.floor(exact); item.fraction = exact - item.minutes; assigned += item.minutes;
        }
        automatic.sort((a,b)=>b.fraction-a.fraction);
        for (let i=0; automatic.length && assigned<capacity; i++,assigned++) automatic[i % automatic.length].minutes++;

        for (const item of portions) {
          distribution.set(item.subject, item.minutes);
          allocated.set(
            item.subject,
            (allocated.get(item.subject) || 0) + item.minutes
          );
        }

        for (const item of calendarPriorities) {
          const minutes = distribution.get(item.subject) || 0;
          if (!minutes) continue;

          const reviewPool = dueQuestions(item.pool);

          tasks.push({
            id: JSON.stringify([
              planningKey,
              localDateKey(cursor),
              item.subject
            ]),
            subject: item.subject,
            minutes,
            activity: reviewPool.length
              ? 'Revisões identificadas e conteúdo pendente'
              : item.remainingTopics
                ? 'Avançar nos tópicos pendentes'
                : 'Consolidar desempenho',
            pool: item.pool,
            reviewPool
          });
        }
      }

      automaticCalendar.push({
        date: localDateKey(cursor),
        minutes: tasks.reduce((sum, task) => sum + task.minutes, 0),
        tasks
      });

      cursor.setDate(cursor.getDate() + 1);
    }
  }

  const calendarMinutes = automaticCalendar.reduce(
    (sum, day) => sum + day.minutes, 0
  );

  // EDT28_CALENDAR_HISTORY_V1
  const calendarHistoryKey =
    planningKey + ':calendar-history-v1';

  type CalendarHistoryDay = {
    date: string;
    minutes: number;
    tasks: Array<{
      id: string;
      subject: string;
      minutes: number; recoveryMinutes?: number;}>;
  };

  const [calendarHistoryState, setCalendarHistoryState] =
    useState<{
      key: string;
      days: CalendarHistoryDay[];
    } | null>(null);

  const calendarHistory =
    calendarHistoryState?.key === calendarHistoryKey
      ? calendarHistoryState.days
      : [];

  useEffect(() => {
    try {
      const stored = JSON.parse(
        localStorage.getItem(calendarHistoryKey) || '[]'
      );

      const days: CalendarHistoryDay[] =
        Array.isArray(stored)
          ? stored.filter(day =>
              day &&
              typeof day.date === 'string' &&
              /^\d{4}-\d{2}-\d{2}$/.test(day.date) &&
              Number.isFinite(day.minutes) &&
              Array.isArray(day.tasks)
            )
          : [];

      setCalendarHistoryState({
        key: calendarHistoryKey,
        days
      });
    } catch {
      setCalendarHistoryState({
        key: calendarHistoryKey,
        days: []
      });
    }
  }, [calendarHistoryKey]);



  const calendarTodayKey = localDateKey(today);
  const clockDay = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(today);
  const [clockRefresh,setClockRefresh] = useState(0);
  useEffect(()=>{const refresh=()=>setClockRefresh(v=>v+1);window.addEventListener('decorei:clock-updated',refresh);window.addEventListener('storage',refresh);return()=>{window.removeEventListener('decorei:clock-updated',refresh);window.removeEventListener('storage',refresh);};},[]);
  const clockTotals = readClockTotals(userId, clockDay);
  void clockRefresh;




  // EDT32_OVERDUE_BALANCE_V1
  const overdueCalendarDays =
    calendarHistory
      .filter(day => day.date < calendarTodayKey)
      .map(day => {

        const planned = Math.max(
          0,
          Number(day.minutes) || 0
        );

        const completed = activityRows
          .filter(row =>
            row.activity_date === day.date &&
            ['completed', 'partial'].includes(row.status)
          )
          .reduce(
            (sum, row) =>
              sum + activityMinutes(row),
            0
          );

        return {
          date: day.date,
          planned,
          completed,
          remaining: Math.max(
            0,
            planned - completed
          )
        };
      })
      .filter(day => day.remaining > 0)
      .sort((a, b) =>
        a.date.localeCompare(b.date)
      );

  const overdueCalendarMinutes =
    overdueCalendarDays.reduce(
      (total, day) => total + day.remaining,
      0
    );

  // A capacidade futura ja pertence ao plano.
  // O saldo atrasado nao cria horas adicionais.
  const recoverableOverdueMinutes =
    Math.min(
      overdueCalendarMinutes,
      Math.max(0, calendarMinutes)
    );

  const uncoveredOverdueMinutes =
    Math.max(
      0,
      overdueCalendarMinutes -
        recoverableOverdueMinutes
    );

  // EDT28_REMOTE_CALENDAR_V1
  const calendarRemoteStatus = useEdictRemoteState(
    edict?.remoteId,
    'calendar',
    calendarHistoryKey,
    0,
    calendarHistoryState?.key === calendarHistoryKey
  );

  // EDT33_REPROGRAMMING_V1

  const recoveryPreferenceKey =
    planningKey + ':recovery-enabled-v1';

  const [recoveryPreference, setRecoveryPreference] =
    useState<{
      key: string;
      enabled: boolean;
    } | null>(null);

  const recoveryEnabled = sessionPrefs.recoveryEnabled ?? (
    recoveryPreference?.key === recoveryPreferenceKey
      ? recoveryPreference.enabled
      : false);

  useEffect(() => {
    let enabled = false;

    try {
      enabled =
        localStorage.getItem(
          recoveryPreferenceKey
        ) === 'true';
    } catch {
      enabled = false;
    }

    setRecoveryPreference({
      key: recoveryPreferenceKey,
      enabled
    });

  }, [recoveryPreferenceKey]);

  const toggleRecovery = (enabled: boolean) => {
    // EDT34: use the existing revision-controlled preferences document.
    // Legacy local value is preserved as fallback for older documents.
    saveSessionPrefs({...sessionPrefs, recoveryEnabled:enabled});
  };

  // Identifica a matéria de cada atividade
  // utilizando o tópico vinculado ao edital.

  const recoverySubjectByTopic = new Map(
    edict.topics.map(topic => [
      String(topic.id),
      topic.subject
    ])
  );

  // EDT28_DEBT_PRECISION_V2
  // EDT34_DEBT_AMORTIZATION_V1

  const historicalDebt = new Map<string, number>();
  const recoveredHistoricalDebt = new Map<string, number>();

  if (currentActivities?.loaded) {

    const plannedByDate =
      new Map<string, Map<string, number>>();

    const completedByDate =
      new Map<string, Map<string, number>>();

    const addMinutes = (
      collection: Map<string, Map<string, number>>,
      date: string,
      subject: string,
      minutes: number
    ) => {

      if (!Number.isFinite(minutes) || minutes <= 0) {
        return;
      }

      let subjects = collection.get(date);

      if (!subjects) {
        subjects = new Map<string, number>();
        collection.set(date, subjects);
      }

      subjects.set(
        subject,
        (subjects.get(subject) || 0) + minutes
      );
    };

    // Mantem apenas um registro por data.

    const uniqueHistory = new Map(
      calendarHistory.map(day => [
        day.date,
        day
      ])
    );

    // Previsao original de cada materia.

    for (const day of uniqueHistory.values()) {

      if (day.date > calendarTodayKey) continue;

      const seenTasks = new Set<string>();

      for (const task of day.tasks) {

        if (
          !task ||
          typeof task.subject !== 'string' ||
          !task.subject.trim()
        ) continue;

        const taskKey =
          task.id ||
          JSON.stringify([
            day.date,
            task.subject
          ]);

        if (seenTasks.has(taskKey)) continue;

        seenTasks.add(taskKey);

        addMinutes(
          plannedByDate,
          day.date,
          task.subject,
          Math.max(
            0,
            Math.floor(Number(task.minutes) || 0) -
              Math.max(
                0,
                Math.floor(
                  Number(task.recoveryMinutes) || 0
                )
              )
          )
        );
      }
    }

    // Se o dia atual ainda nao estiver no
    // historico, utiliza a previsao original.

    if (!uniqueHistory.has(calendarTodayKey)) {

      const todayPlan = automaticCalendar.find(
        day => day.date === calendarTodayKey
      );

      if (todayPlan) {

        for (const task of todayPlan.tasks) {

          addMinutes(
            plannedByDate,
            calendarTodayKey,
            task.subject,
            Math.max(
              0,
              Math.floor(Number(task.minutes) || 0)
            )
          );
        }
      }
    }

    // Atividades concluidas ou parcialmente
    // concluidas, vinculadas a materias.

    const seenActivities = new Set<string>();

    for (const activity of activityRows) {

      if (
        activity.activity_date > calendarTodayKey ||
        !activity.topic_id ||
        !['completed', 'partial'].includes(
          activity.status
        )
      ) continue;

      const subject =
        recoverySubjectByTopic.get(
          String(activity.topic_id)
        );

      if (!subject) continue;

      const activityKey = String(activity.id);

      if (seenActivities.has(activityKey)) {
        continue;
      }

      seenActivities.add(activityKey);

      addMinutes(
        completedByDate,
        activity.activity_date,
        subject,
        activityMinutes(activity)
      );
    }

    // Processamento cronologico.
    // Excedentes posteriores amortizam atrasos
    // anteriores da mesma materia.

    const dates = Array.from(
      new Set([
        ...plannedByDate.keys(),
        ...completedByDate.keys()
      ])
    ).sort();

    for (const date of dates) {

      const planned =
        plannedByDate.get(date) ||
        new Map<string, number>();

      const completed =
        completedByDate.get(date) ||
        new Map<string, number>();

      const subjects = new Set([
        ...planned.keys(),
        ...completed.keys()
      ]);

      for (const subject of subjects) {

        const previousDebt =
          historicalDebt.get(subject) || 0;

        const plannedMinutes =
          planned.get(subject) || 0;

        const completedMinutes =
          completed.get(subject) || 0;

        const surplus = Math.max(
          0,
          completedMinutes - plannedMinutes
        );

        const amortized = Math.min(
          previousDebt,
          surplus
        );

        // O dia atual nao gera atraso antes
        // de terminar.

        const newDebt =
          date < calendarTodayKey
            ? Math.max(
                0,
                plannedMinutes - completedMinutes
              )
            : 0;

        const balance = Math.max(
          0,
          previousDebt -
            amortized +
            newDebt
        );

        if (balance > 1e-9) {
          historicalDebt.set(subject, balance);
        } else {
          historicalDebt.delete(subject);
        }

        if (amortized > 0) {

          recoveredHistoricalDebt.set(
            subject,
            (recoveredHistoricalDebt.get(subject) || 0) +
              amortized
          );
        }
      }
    }
  }

  const amortizedHistoricalMinutes =
    Array.from(
      recoveredHistoricalDebt.values()
    ).reduce(
      (sum, minutes) => sum + minutes,
      0
    );

  const recoveryDebtMinutes =
    Array.from(historicalDebt.values())
      .reduce((sum, minutes) => sum + minutes, 0);

  const remainingDebt =
    new Map(historicalDebt);

  let reprogrammedMinutes = 0;

  const reprogrammedCalendar: CalendarDay[] =
    automaticCalendar.map(day => {

      if (
        !currentActivities?.loaded ||
        day.minutes <= 0 ||
        day.tasks.length === 0
      ) {
        return day;
      }

      const tasks: CalendarTask[] =
        day.tasks.map(task => ({
          ...task,
          recoveryMinutes: 0
        }));

      // Reserva até 30% da capacidade diária
      // para recuperar atrasos, sem criar
      // minutos adicionais.

      let recoveryBudget = Math.floor(
        day.minutes * 0.30
      );

      const pending = Array.from(
        remainingDebt.entries()
      )
        .filter(([, minutes]) => minutes > 1e-9)
        .sort((a, b) => b[1] - a[1]);

      for (const [subject, debt] of pending) {

        if (recoveryBudget <= 0) break;

        const priority = calendarPriorities.find(
          item => item.subject === subject
        );

        if (!priority) continue;

        const requested = Math.min(
          recoveryBudget,
          Math.ceil(debt - 1e-9)
        );

        let target = tasks.find(
          task => task.subject === subject
        );

        if (!target && tasks.length >= sessionPrefs.limit) continue;
        // Primeiro utiliza os minutos que
        // já pertencem à própria matéria.

        const existing = target
          ? Math.min(
              requested,
              Math.max(
                0,
                target.minutes -
                  (target.recoveryMinutes || 0)
              )
            )
          : 0;

        let recovered = existing;

        if (target) {

          target.recoveryMinutes =
            (target.recoveryMinutes || 0) +
            existing;
        }

        // Se necessário, redistribui parte
        // dos minutos de outras matérias,
        // preservando pelo menos metade
        // da previsão de cada doadora.

        let needed = requested - existing;

        for (const donor of tasks) {

          if (needed <= 0) break;
          if (donor.subject === subject) continue;

          const originalMinutes =
            day.tasks.find(
              task => task.subject === donor.subject
            )?.minutes || 0;

          const protectedMinutes = Math.max(
            Math.ceil(originalMinutes / 2),
            donor.recoveryMinutes || 0
          );

          const transferable = Math.min(
            needed,
            Math.max(
              0,
              donor.minutes - protectedMinutes
            )
          );

          if (transferable <= 0) continue;

          if (!target) {

            target = {
              id: JSON.stringify([
                planningKey,
                day.date,
                subject
              ]),
              subject,
              minutes: 0,
              recoveryMinutes: 0,
              activity: 'Recuperar conteúdo pendente',
              pool: priority.pool,
              reviewPool: dueQuestions(priority.pool)
            };

            tasks.push(target);
          }

          donor.minutes -= transferable;
          target.minutes += transferable;

          target.recoveryMinutes =
            (target.recoveryMinutes || 0) +
            transferable;

          recovered += transferable;
          needed -= transferable;
        }

        if (recovered > 0) {

          remainingDebt.set(
            subject,
            Math.max(0, debt - recovered)
          );

          recoveryBudget -= recovered;
          reprogrammedMinutes += Math.min(debt, recovered);
        }
      }

      const validTasks = tasks.filter(
        task => task.minutes > 0
      );

      const originalTotal = day.tasks.reduce(
        (sum, task) => sum + task.minutes,
        0
      );

      const adjustedTotal = validTasks.reduce(
        (sum, task) => sum + task.minutes,
        0
      );

      if (originalTotal !== adjustedTotal) {
        throw new Error(
          'Redistribuição alterou a capacidade diária.'
        );
      }

      return {
        ...day,
        tasks: validTasks
      };
    });

  const remainingRecoveryMinutes =
    Math.max(
      0,
      recoveryDebtMinutes -
        reprogrammedMinutes
    );

  const effectiveCalendar = recoveryEnabled
    ? reprogrammedCalendar
    : automaticCalendar;

  // EDT35_EFFECTIVE_HISTORY_V1

  const effectiveCalendarSnapshot = JSON.stringify(
    effectiveCalendar.map(day => ({
      date: day.date,
      minutes: day.minutes,

      tasks: day.tasks.map(task => ({
        id: task.id,
        subject: task.subject,
        minutes: task.minutes,
        recoveryMinutes: task.recoveryMinutes || 0
      }))
    }))
  );

  useEffect(() => {

    if (
      calendarHistoryState?.key !== calendarHistoryKey ||
      !weeklyValid ||
      !examValid ||
      !currentActivities?.loaded ||
      (Boolean(edict.remoteId) && calendarRemoteStatus.status !== 'Sincronizado' &&
        calendarRemoteStatus.status !== 'Aguardando dados locais') ||
      recoveryPreference?.key !== recoveryPreferenceKey
    ) {
      return;
    }

    try {

      const future = JSON.parse(
        effectiveCalendarSnapshot
      ) as CalendarHistoryDay[];

      if (!Array.isArray(future)) {
        throw new Error(
          'Calendário efetivo inválido.'
        );
      }

      // Nao reescreve dias anteriores nem
      // altera a previsao historica do dia atual.

      const preserved = calendarHistoryState.days
        .filter(day => day.date <= calendarTodayKey);

      const preservedDates = new Set(
        preserved.map(day => day.date)
      );

      const nextDays = [
        ...preserved,
        ...future.filter(day =>
          day.date >= calendarTodayKey &&
          !preservedDates.has(day.date)
        )
      ].sort((a, b) =>
        a.date.localeCompare(b.date)
      );

      const serialized = JSON.stringify(nextDays);

      const previous = JSON.stringify(
        calendarHistoryState.days
      );

      if (serialized === previous) return;

      localStorage.setItem(
        calendarHistoryKey,
        serialized
      );

      setCalendarHistoryState({
        key: calendarHistoryKey,
        days: nextDays
      });

    } catch (error) {

      console.warn(
        'Falha ao persistir calendário efetivo.',
        error
      );
    }

  }, [
    calendarHistoryState,
    calendarHistoryKey,
    calendarTodayKey,
    effectiveCalendarSnapshot,
    weeklyValid,
    examValid,
    currentActivities?.loaded,
    edict.remoteId,
    calendarRemoteStatus.status,
    recoveryPreference,
    recoveryPreferenceKey
  ]);

  const activeDate = edictView === 'calendar' ? selectedDate : calendarTodayKey;
  const cursorDate = new Date(activeDate + 'T12:00:00');
  const monthStart = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1, 12);
  const monthDays = new Date(cursorDate.getFullYear(), cursorDate.getMonth()+1, 0).getDate();
  const gridStart = new Date(calendarMode === 'month' ? monthStart : cursorDate);
  gridStart.setDate(gridStart.getDate() - gridStart.getDay());
  const gridDays = Array.from({length: calendarMode === 'month' ? Math.ceil((monthStart.getDay()+monthDays)/7)*7 : 7}, (_,i) => {
    const d = new Date(gridStart); d.setDate(d.getDate()+i); return d;
  });
  const calendarByDate = new Map(effectiveCalendar.map(d => [d.date,d]));
  for (const day of calendarHistory) {
    if (day.date < calendarTodayKey && !calendarByDate.has(day.date)) {
      calendarByDate.set(day.date, {...day, tasks: day.tasks.map(task => ({...task, activity: 'Previsão histórica preservada', pool: [], reviewPool: []}))});
    }
  }
  // EDT35: consultar a previsão histórica sem reconstruir sessões realizadas.
  const historicalDay = activeDate <= calendarTodayKey
    ? calendarHistory.find(day => day.date === activeDate)
    : undefined;
  const visibleCalendar: CalendarDay[] = historicalDay ? [{
    date: historicalDay.date,
    minutes: historicalDay.minutes,
    tasks: historicalDay.tasks.map(task => ({...task,
      activity: activeDate === calendarTodayKey ? 'Sessão planejada preservada' : 'Previsão histórica preservada', pool: activeDate === calendarTodayKey ? (calendarPriorities.find(item=>item.subject===task.subject)?.pool || []) : [], reviewPool: activeDate === calendarTodayKey ? dueQuestions(calendarPriorities.find(item=>item.subject===task.subject)?.pool || []) : []
    }))
  }] : effectiveCalendar.filter(d => d.date === activeDate);
  function linkedTaskMinutes(taskId: string, date: string) {
    const unique = new Map(activityRows.filter(row => {
      const meta = row.metadata as {planned_task_id?: string; planned_task_date?: string} | null;
      return meta?.planned_task_id === taskId && meta?.planned_task_date === date && row.activity_date === date && ['completed','partial'].includes(row.status);
    }).map(row => [row.id, row]));
    return Array.from(unique.values()).reduce((sum,row)=>sum+activityMinutes(row),0);
  }
  function taskStatus(task: CalendarTask, date: string) {
    if (!currentActivities?.loaded) return 'Histórico não confirmado';
    const original = calendarHistory.find(d=>d.date===date)?.tasks.find(t=>t.id===task.id);
    const target = original?.minutes ?? task.minutes;
    const done = linkedTaskMinutes(task.id,date);
    return done >= target ? 'Concluída' : done > 0 ? (date < calendarTodayKey ? 'Parcial · atrasada' : 'Parcial') : date < calendarTodayKey ? 'Atrasada · sem vínculo confirmado' : 'Pendente';
  }
  const moveCalendar = (direction: number) => {
    const d = new Date(cursorDate);
    if (calendarMode === 'month') { d.setDate(1); d.setMonth(d.getMonth()+direction); }
    else d.setDate(d.getDate()+direction*(calendarMode === 'week' ? 7 : 1));
    setSelectedDate(localDateKey(d));
  };

  // EDT_REMOTE_PLAN_V1

  const [remotePlan, setRemotePlan] = useState<{
    key: string;
    revision: number;
    loaded: boolean;
    busy: boolean;
    message: string;
  } | null>(null);

  const currentRemotePlan =
    remotePlan?.key === planningKey ? remotePlan : null;

  // EDT_AUTO_PLAN_LOAD_V1
  const planningRequest = useRef(0);
  const activePlanningKey = useRef(planningKey);

  useEffect(() => {
    activePlanningKey.current = planningKey;
    planningRequest.current++;
    return () => {
      planningRequest.current++;
    };
  }, [planningKey]);

  async function loadRemotePlanning() {
    const id = edict.remoteId;
    const requestKey = planningKey;

    if (!id || currentRemotePlan?.busy) return;

    const request = ++planningRequest.current;
    const editVersion = planEditVersion.current;

    const isCurrent = () =>
      planningRequest.current === request &&
      activePlanningKey.current === requestKey;

    try {
      localStorage.setItem(
        requestKey + ':before-remote-load',
        JSON.stringify({
          planning,
          weekly,
          savedAt: new Date().toISOString()
        })
      );
    } catch {
      setRemotePlan({
        key: requestKey,
        revision: 0,
        loaded: false,
        busy: false,
        message: 'Não foi possível preservar a configuração local. Carregamento interrompido.'
      });
      return;
    }

    setRemotePlan({
      key: requestKey,
      revision: 0,
      loaded: false,
      busy: true,
      message: 'Consultando planejamento...'
    });

    try {
      const { data, error } = await planningClient
        .from('edict_planning_settings')
        .select('revision,weekly_minutes,subject_weights,weight_sources')
        .eq('user_id', userId)
        .eq('edict_id', id)
        .maybeSingle();

      if (!isCurrent()) return;

      if (error) throw error;

      if (!data) {
        setRemotePlan({
          key: requestKey,
          revision: 0,
          loaded: true,
          busy: false,
          message: 'Nenhum planejamento remoto. Você pode salvar o atual.'
        });
        return;
      }

      const revision = Number(data.revision);

      if (!Number.isSafeInteger(revision) || revision < 1) {
        throw new Error('Revisão remota inválida.');
      }

      const values = data.weekly_minutes;

      if (
        !Array.isArray(values) ||
        values.length !== 7 ||
        values.some(v =>
          !Number.isInteger(v) || v < 0 || v > 1440
        )
      ) {
        throw new Error('Disponibilidade remota inválida.');
      }

      const weights: Record<string, string> = {};

      for (const [name, value] of Object.entries(
        data.subject_weights || {}
      )) {
        if (
          typeof value === 'number' &&
          Number.isFinite(value) &&
          value >= 0
        ) {
          weights[name] = String(value);
        }
      }

      if (planEditVersion.current !== editVersion) {
        setRemotePlan({
          key: requestKey,
          revision,
          loaded: false,
          busy: false,
          message: 'Há alterações locais durante o carregamento. Salve uma cópia local antes de consultar novamente.'
        });
        return;
      }

      setPendingPlanKey(previous =>
        previous === requestKey ? null : previous
      );

      setWeeklyDraft({
        key: requestKey + ':weekly',
        values: values.map(String)
      });

      setPlanningDraft({
        key: requestKey,
        value: {
          minutes: String(values[new Date().getDay()]),
          weights,
          weightSources: data.weight_sources || {}
        }
      });

      setRemotePlan({
        key: requestKey,
        revision,
        loaded: true,
        busy: false,
        message: 'Planejamento remoto carregado.'
      });

    } catch (error) {
      if (!isCurrent()) return;

      setRemotePlan({
        key: requestKey,
        revision: 0,
        loaded: false,
        busy: false,
        message: error instanceof Error
          ? error.message
          : String(Reflect.get(Object(error), 'message') || error)
      });
    }
  }

  async function saveRemotePlanning() {
    const id = edict.remoteId;
    const requestKey = planningKey;

    if (
      !id ||
      !weeklyValid ||
      !currentRemotePlan?.loaded ||
      currentRemotePlan.busy ||
      dirty || remoteBusy || syncPending
    ) return;

    const weights: Record<string, number> = {};
    const sources: Record<string, string> = {};

    for (const item of priorities) {
      if (!item.rawWeight.trim()) continue;

      if (!Number.isFinite(item.weight) || item.weight < 0) {
        setRemotePlan({
          ...currentRemotePlan,
          message: 'Confira os pesos informados.'
        });
        return;
      }

      weights[item.subject] = item.weight;
      sources[item.subject] =
        planning.weights[item.subject] !== undefined
          ? (planning.weightSources?.[item.subject] || 'manual')
          : confirmedScores[item.subject] &&
            validScore({
              ...emptyScore,
              ...confirmedScores[item.subject]
            })
            ? 'confirmed_score'
            : 'explicit_edict_text';
    }

    if (planWriteLock.current) return;

    planWriteLock.current = true;

    setPlanningMessage('Sincronizando com a nuvem...');
    const writeVersion = planEditVersion.current;
    const writeRequest = planningRequest.current;

    const isCurrentWrite = () =>
      activePlanningKey.current === requestKey &&
      planningRequest.current === writeRequest;

    setRemotePlan({
      ...currentRemotePlan,
      busy: true,
      message: 'Salvando planejamento...'
    });

    try {
      const { data, error } = await planningClient.rpc(
        'decorei_save_planning_v1',
        {
          p_edict_id: id,
          p_expected_revision: currentRemotePlan.revision,
          p_weekly_minutes: weekly.map(Number),
          p_subject_weights: weights,
          p_weight_sources: sources
        }
      );

      if (error) throw error;

      if (!isCurrentWrite()) return;

      const revision = Number(data?.revision);

      if (
        data?.saved !== true ||
        data?.edict_id !== id ||
        !Number.isSafeInteger(revision) ||
        revision !== currentRemotePlan.revision + 1
      ) {
        throw new Error('Resposta de gravação não confirmada.');
      }

      if (planEditVersion.current === writeVersion) {
        // EDT28_SAVE_STATUS_V1
        const receipt =
          'Salvo na nuvem. Revisao: ' + revision +
          '. Materias com peso: ' + Object.keys(weights).length +
          '. ' +
          (Object.keys(weights).length === 0
            ? 'Somente disponibilidade gravada.'
            : 'Pesos gravados: ' +
              Object.entries(weights)
                .map(([name, value]) => name + ': ' + value)
                .join('; '));

        setPlanningMessage(receipt);
        setCalendarMessage(receipt);
        setPendingPlanKey(previous =>
          previous === requestKey ? null : previous
        );
      }

      setRemotePlan({
        key: requestKey,
        revision,
        loaded: true,
        busy: false,
        message: 'Planejamento sincronizado com a nuvem. ' +
          'Materias com peso: ' + Object.keys(weights).length +
          ' de ' + priorities.length + '. ' +
          (Object.keys(weights).length === 0
            ? 'Somente a disponibilidade foi gravada.'
            : 'Pesos enviados: ' +
              Object.entries(weights)
                .map(([name, value]) => name + ': ' + value)
                .join('; '))
      });

    } catch (error) {
      if (!isCurrentWrite()) return;

      setPlanningMessage('Gravacao remota nao confirmada. ' + String(Reflect.get(Object(error), 'message') || error));
      setRemotePlan({
        ...currentRemotePlan,
        loaded: false,
        busy: false,
        message:
          'Gravação não confirmada. Consulte a versão remota antes de tentar novamente. ' +
          String(Reflect.get(Object(error), 'message') || error)
      });
    } finally {
      planWriteLock.current = false;
    }
  }

  useEffect(() => {
    if (
      !edict.remoteId ||
      dirty ||
      remoteBusy ||
      syncPending ||
      currentRemotePlan
    ) return;

    const timer = window.setTimeout(() => {
      void loadRemotePlanning();
    }, 400);

    return () => window.clearTimeout(timer);
  }, [
    planningKey,
    edict.remoteId,
    dirty,
    remoteBusy,
    syncPending,
    currentRemotePlan
  ]);

  useEffect(() => {
    if (
      pendingPlanKey !== planningKey ||
      !edict.remoteId ||
      !weeklyValid ||
      !currentRemotePlan?.loaded ||
      currentRemotePlan.busy ||
      dirty ||
      remoteBusy ||
      syncPending
    ) return;

    const timer = window.setTimeout(() => {
      void saveRemotePlanning();
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [
    pendingPlanKey,
    planningKey,
    planningDraft,
    weeklyDraft,
    currentRemotePlan,
    weeklyValid,
    dirty,
    remoteBusy,
    syncPending,
    edict.remoteId
  ]);

  const leaves = edict.topics.filter(t =>
    !edict.topics.some(child => child.parentId === t.id)
  );
  const total = leaves.length;
  const done = leaves.filter(t => t.done).length;
  const completion = percent(done, total);

  const groups = Array.from(
    new Set(edict.topics.map(t => t.subject))
  );

  // EDT28_DUPLICATE_COUNT_V1
  const duplicateCount = edict.topics.length -
    new Set(
      edict.topics.map(topic => JSON.stringify([
        normalize(topic.subject),
        normalize(topic.title),
        topic.parentId || ''
      ]))
    ).size;

  const unclassified = edict.topics.filter(
    t => !t.subject.trim() || t.subject === 'A classificar'
  ).length;

  const field =
    'w-full rounded-md border border-sky-400/20 ' +
    'bg-[#081226] px-3 py-2 text-sm text-white';

  function matches(topic: Topic) {
    return (
      filter === 'all' ||
      (filter === 'done' ? topic.done : !topic.done)
    ) && normalize(
      `${topic.subject} ${topic.title}`
    ).includes(normalize(search));
  }

  function depth(topic: Topic) {
    let current = topic;
    let level = 0;
    const visited = new Set([topic.id]);

    while (current.parentId && level < 6) {
      const parent = edict.topics.find(
        t => t.id === current.parentId &&
             t.subject === topic.subject
      );

      if (!parent || visited.has(parent.id)) break;

      visited.add(parent.id);
      level++;
      current = parent;
    }

    return level;
  }

  function orderedTopics(group: Topic[]) {
    const result: Topic[] = [];
    const visited = new Set<string>();
    const ids = new Set(group.map(t => t.id));

    function visit(topic: Topic) {
      if (visited.has(topic.id)) return;
      visited.add(topic.id);
      result.push(topic);

      group.filter(t => t.parentId === topic.id)
        .forEach(visit);
    }

    group.filter(t => !t.parentId || !ids.has(t.parentId))
      .forEach(visit);

    group.forEach(visit);
    return result;
  }

  return (
    <div className="ds-page space-y-3 edt31-refined">
      <style>{` .edt31-refined {min-width:0;max-width:100%;overflow-wrap:anywhere} .edt31-refined .ds-panel {min-width:0;max-width:100%;box-sizing:border-box} .edt31-refined .edt-nav {display:flex;flex-wrap:wrap;gap:8px;padding:12px} .edt31-refined .edt-nav button,.edt31-refined .edt-nav label {min-height:40px;padding:8px 12px;border:1px solid rgba(100,160,190,.35);border-radius:8px;white-space:normal;max-width:100%} .edt31-refined .edt-nav button[aria-pressed=true] {background:rgba(56,150,220,.22);border-color:#60a5fa} .edt31-refined .edt-subnav {display:flex;flex-wrap:wrap;gap:8px;width:100%;border-top:1px solid rgba(100,160,190,.25);padding-top:12px} .edt31-refined .ds-control-action {white-space:normal;max-width:100%;min-height:36px;border-radius:8px} .edt31-refined input:not([type=checkbox]):not([type=radio]):not([type=file]),.edt31-refined select,.edt31-refined textarea {min-width:0;max-width:100%;box-sizing:border-box} .edt31-refined .edt-score {border:1px solid rgba(100,160,190,.3);border-radius:8px;padding:10px;min-width:0} @media(max-width:640px){.edt31-refined .edt-nav button,.edt31-refined .edt-nav label {flex:1 1 130px;margin-left:0} .edt31-refined .edt-subnav button {flex:1 1 120px} .edt31-refined .edt-score .grid {grid-template-columns:minmax(0,1fr)} } `}</style>
      {confirmation && (
        <DS9SectionBox
          className="ds-panel space-y-2 border border-sky-400/30"
          role="alert"
        >
          <p className="text-sm">
            {confirmation.message}
          </p>

          <div className="flex flex-wrap justify-end gap-2">
            <DSButton
              type="button"
              className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
              onClick={() => setConfirmation(null)}
            >
              Cancelar
            </DSButton>

            <DSButton
              type="button"
              className="ds-primary"
              onClick={() => {
                const action = confirmation.action;
                setConfirmation(null);
                action();
              }}
            >
              Confirmar
            </DSButton>
          </div>
        </DS9SectionBox>
      )}
      <div style={{display: stage === 'import' || stage === 'preview' || (stage === 'planning' && edictView === 'settings') ? undefined : 'none'}}>
      <DS9SectionBox className="ds-panel space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-sm">Meus editais</strong>
          <DSButton
            type="button"
            className="ds-control-action ml-auto"
            disabled={remoteBusy || busy}
            onClick={() => {
              if (dirty || syncPending) {
                confirmInline(
                  'Criar outro edital? O atual será preservado em uma cópia local.',
                  newEdict
                );
              } else {
                newEdict();
              }
            }}
          >
            + Novo edital
          </DSButton>
          <DSButton
            type="button"
            className="ds-primary"
            disabled={remoteBusy || busy}
            onClick={() => void synchronizeEdict()}
          >
            {remoteBusy
              ? 'Aguarde...'
              : 'Sincronizar com Supabase'}
          </DSButton>
        </div>

        <DSSelect
          className={field}
          aria-label="Editais salvos"
          value=""
          disabled={remoteBusy || busy}
          onChange={e => {
            if (e.target.value) {
              const selectedId = e.target.value;

              if (dirty || syncPending) {
                confirmInline(
                  'Abrir outro edital? O atual será preservado em uma cópia local.',
                  () => void openRemote(selectedId)
                );
              } else {
                void openRemote(selectedId);
              }
            }
          }}
        >
          <option value="">Abrir edital salvo na nuvem</option>
          {remoteList.map(item => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </DSSelect>

        {archivedEdicts.length > 0 && <details className="space-y-2">
          <summary className="cursor-pointer text-sm">Editais arquivados</summary>
          {archivedEdicts.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm">{item.title}</span>
            <DSButton type="button" disabled={remoteBusy || busy || dirty || syncPending}
              onClick={() => void restoreSavedEdict(item)}>Restaurar para revisão</DSButton>
            <DSButton type="button" disabled={remoteBusy || busy || dirty || syncPending || item.id === edict.remoteId}
              onClick={() => void deleteArchivedEdict(item)}>Excluir definitivamente</DSButton>
          </div>)}
        </details>}

        {remoteList.length > 0 && <details className="space-y-2">
          <summary className="cursor-pointer text-sm">Gerenciar editais salvos</summary>
          <p className="text-xs">Para remover um edital ativo, abra outro edital primeiro. Sincronize alterações pendentes antes de arquivar.</p>
          {remoteList.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm">{item.title}</span>
            <DSButton type="button" disabled={remoteBusy || busy || dirty || syncPending || item.id === edict.remoteId}
              onClick={() => void archiveSavedEdict(item)}>Arquivar edital</DSButton>
          </div>)}
        </details>}

        <p className="text-xs text-sky-200/70">
          {edict.remoteId
            ? 'Edital vinculado ao armazenamento remoto.'
            : 'Edital local ainda não sincronizado.'}
          {' '}
          {remoteBusy
            ? 'Sincronizando...'
            : syncPending
              ? 'Sincronização pendente.'
              : edict.remoteId
                ? 'Salvamento remoto automático habilitado.'
                : 'Sincronize para cadastrar na nuvem.'}
        </p>
      </DS9SectionBox>
      </div>
      <DS9SectionBox className="ds-panel space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <PageTitle className="text-lg font-semibold">
              Edital Verticalizado
            </PageTitle>
            {edict.name && (
              <p className="text-xs text-sky-200/75">
                {edict.name}
              </p>
            )}
          </div>

          <span className="text-xs text-sky-200/60">
            Local + Supabase
          </span>
        </div>

        <div className="grid grid-cols-3 divide-x divide-sky-400/15 text-center">
          {[
            ['Tópicos', total],
            ['Estudados', done],
            ['Conclusão', `${completion}%`]
          ].map(([label, value]) => (
            <div key={label} className="px-2 py-1">
              <div className="text-xs text-sky-200/70">
                {label}
              </div>
              <strong className="text-lg">{value}</strong>
            </div>
          ))}
        </div>

        <Progress value={completion} />
        {stage==='planning' && edictView==='overview' && <p className="text-xs opacity-80">Cronômetro geral neste dispositivo: {clockTotals ? Math.floor(clockTotals.measured/60) : "—"} min medidos hoje sem sobreposição; histórico/ajustes: {clockTotals ? Math.floor(clockTotals.separate/60) : "—"} min (separados das questões).</p>}
        {stage==='planning' && edictView==='overview' && <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[['Dias até a prova',examValid&&exam?Math.ceil((exam.getTime()-today.getTime())/86400000):'—'],['Tempo previsto hoje',`${calendarByDate.get(calendarTodayKey)?.minutes ?? 0} min`],['Matérias',calendarPriorities.length],['Saldo em atraso',`${overdueCalendarMinutes} min`]].map(([label,value])=><div key={label} className="rounded-lg border border-sky-400/20 p-3 min-w-0"><div className="text-xs opacity-70">{label}</div><strong className="text-lg">{value}</strong></div>)}</div>}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {activities.map(activity => {
            const count = edict.topics.filter(
              t => t.activities?.[activity.key]
            ).length;

            return (
              <div key={activity.key} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span>{activity.label}</span>
                  <span>{count}/{total}</span>
                </div>
                <Progress value={percent(count, total)} />
              </div>
            );
          })}
        </div>

        <p className="text-xs text-sky-200/60">
          Indicadores acima declarados manualmente.
          O desempenho real aparece em cada matéria.
          {' '}{lawArticles.length} artigos disponíveis na biblioteca.
        </p>
      </DS9SectionBox>

      <nav className="ds-panel edt-nav"
        aria-label="Etapas do edital">
        {([['overview','Visão geral'],['content','Conteúdo'],['planning','Planejamento'],['calendar','Calendário'],['settings','Configurações']] as const).map(([value,label]) => {
          const active = stage === 'tracking' ? value === 'content' : stage === 'import' || stage === 'preview' ? value === 'settings' : value === edictView;
          return <DSButton key={value} type="button" disabled={remoteBusy || busy} aria-pressed={active} className={'ds-control-action '+(active?'bg-sky-600/30 border border-sky-400/30':'')} onClick={()=>{setError('');setEditing(null);if(value==='content'){setStage('tracking');}else{setEdictView(value);setStage('planning');}}}>{label}</DSButton>;
        })}
        {(edictView === 'settings' || stage === 'import' || stage === 'preview') && <div className="edt-subnav">
          {([['import','Importação'],['preview','Conferência'],['planning','Preferências de estudo']] as const).map(([value,label])=><DSButton key={value} type="button" disabled={remoteBusy||busy} aria-pressed={stage===value} onClick={()=>{setEdictView('settings');setStage(value);setEditing(null);}}>{label}</DSButton>)}
        </div>}
        <label className="ds-control-action cursor-pointer">
          Recuperar exportação TXT
          <DSInput type="file" accept=".txt" className="sr-only" disabled={busy || remoteBusy}
            onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void importFile(file); }} />
        </label>
        <DSButton
          type="button"
          className="ds-primary ml-auto"
          disabled={remoteBusy || busy || Boolean(initial.error)}
          onClick={() => save()}
        >
          Salvar alterações
        </DSButton>
      </nav>
      <p className="text-xs opacity-80 px-2">{stage === 'tracking' ? 'Conteúdo: marque tópicos estudados e acesse questões, revisões e legislação vinculadas.' : stage === 'import' ? 'Importação: carregue o documento oficial do concurso.' : stage === 'preview' ? 'Conferência: revise os dados extraídos, os tópicos e a pontuação oficial.' : edictView === 'settings' ? 'Configurações: ajuste disponibilidade, duração das sessões, prioridades e sincronização.' : edictView === 'planning' ? 'Planejamento: acompanhe atividades realizadas, saldo de tempo e atrasos.' : edictView === 'calendar' ? 'Calendário: escolha uma data para consultar as sessões previstas.' : 'Visão geral: acompanhe o progresso declarado e as sessões previstas para hoje.'}</p>
      {/* EDT36A18_PENDING_CONFERENCE */}
      {(stage === 'tracking' || stage === 'planning') &&
        (dirty || revisionProposal || !edict.topics.length) && (
        <DS9SectionBox className="ds-panel space-y-3">
          <h2 className="text-sm font-semibold text-sky-200">
            {stage === 'tracking'
              ? 'Acompanhamento'
              : 'Planejamento'}
          </h2>

          <p className="text-xs text-slate-300">
            A navega&ccedil;&atilde;o est&aacute; dispon&iacute;vel.
            Conclua a confer&ecirc;ncia do edital para
            liberar os controles operacionais.
            Seu rascunho permanece preservado.
          </p>

          <DSButton
            type="button"
            className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
            onClick={() => {
              setError('');
              setStage('preview');
            }}
          >
            Voltar para confer&ecirc;ncia
          </DSButton>
        </DS9SectionBox>
      )}


      {stage === 'planning' && !dirty && !revisionProposal && edict.topics.length > 0 && (
      <DS9SectionBox className="ds-panel space-y-3">
        <SectionTitle className="text-sm font-semibold">
          Planejamento automático de estudos
        </SectionTitle>

        <p className="text-xs text-sky-200/70">
          Configure sua disponibilidade semanal.
          A distribuição considera os tópicos, as revisões
          identificadas e o desempenho registrado.
        </p>

        {(
          <>
            <div className="space-y-3" style={{display:edictView==='settings'?undefined:'none'}}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs">
                Data da prova
                <DSInput
                  type="date"
                  className={field}
                  value={edict.examDate || ''}
                  disabled={remoteBusy || busy}
                  onChange={e => update({
                    ...edict,
                    examDate: e.target.value
                  })}
                />
              </label>

              <label className="text-xs">
                Minutos disponíveis hoje
                <DSInput
                  className={field}
                  type="number"
                  min={1}
                  max={1440}
                  value={planning.minutes}
                  onChange={e => changePlanning({
                    ...planning,
                    minutes: e.target.value
                  })}
                />
              </label>
            </div>

            <div className="border-t border-sky-400/20 pt-3 space-y-3">
              <h3 className="text-sm font-semibold">
                Planejamento automático até a prova
              </h3>

              <p className="text-xs text-sky-200/70">
                Informe somente sua disponibilidade semanal.
                Use zero nos dias de descanso.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {weekLabels.map((label, index) => (
                  <label key={label} className="text-xs">
                    {label}
                    <DSInput
                      className="block w-full rounded border border-sky-400/20 bg-transparent p-2 mt-1"
                      type="number"
                      min={0}
                      max={1440}
                      placeholder="Minutos"
                      value={weekly[index]}
                      onChange={e => setWeekDay(index, e.target.value)}
                    />
                  </label>
                ))}
              </div>

              <div className="rounded-lg border border-sky-400/20 p-3 space-y-2">
                <label className="flex flex-wrap items-center gap-2 text-sm"><span>Máximo de matérias por dia</span>
                  <DSInput className="w-24 max-w-full min-w-0" type="number" min={1} max={20} value={sessionPrefs.limit} onChange={e=>{const n=Number(e.target.value); if(Number.isInteger(n)&&n>=1&&n<=20) saveSessionPrefs({...sessionPrefs,limit:n});}} />
                </label>
                <p className="text-xs opacity-80">Minutos por sessão de cada matéria. Zero significa distribuição automática. A capacidade diária nunca é excedida. Preferências sincronizadas quando o edital está salvo na nuvem.</p>
                <div className="grid gap-3" style={{gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))"}}>{calendarPriorities.map(item=><label key={item.subject} className="text-xs min-w-0 break-words">{item.subject}<DSInput className="block w-full min-w-0 mt-1" type="number" min={0} max={1440} value={sessionPrefs.durations[item.subject] || 0} onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=0&&n<=1440) saveSessionPrefs({...sessionPrefs,durations:{...sessionPrefs.durations,[item.subject]:n}});}} /></label>)}</div>
                <p role="status" className="text-xs">Preferências de sessões e recuperação de atrasos: {edict.remoteId ? prefsSync.status : 'Somente neste dispositivo'}</p>
                {prefsSync.conflict && <div className="flex flex-wrap gap-2"><p className="w-full text-xs">Versões diferentes. Ambas serão preservadas. Ao recuperar a nuvem, recarregue a página antes de editar.</p><DSButton type="button" disabled={prefsSync.resolving} onClick={()=>{if(window.confirm('Manter as preferências deste dispositivo?')) void prefsSync.resolve('local');}}>Usar deste dispositivo</DSButton><DSButton type="button" disabled={prefsSync.resolving} onClick={()=>{if(window.confirm('Recuperar preferências da nuvem?')) void prefsSync.resolve('remote');}}>Recuperar da nuvem</DSButton></div>}
              </div>
              <DSButton
                type="button"
                className="ds-primary"
                onClick={saveWeekly}
              >
                Salvar disponibilidade
              </DSButton>
              {calendarMessage && (
                <div role="status" aria-live="polite"
                  style={{
                    padding: '12px',
                    marginTop: '10px',
                    border: '1px solid #38bdf8',
                    borderRadius: '8px'
                  }}>
                  {calendarMessage}
                </div>
              )}
              {/* EDT28_FEEDBACK_V3 */}
              <div role="status" aria-live="polite"
                style={{
                  display: 'block',
                  padding: '12px',
                  marginTop: '10px',
                  border: '1px solid rgba(56,189,248,.45)',
                  borderRadius: '8px',
                  background: 'rgba(14,116,144,.12)'
                }}>
                {!edict.remoteId
                  ? 'Sincronize primeiro o edital.'
                  : dirty || remoteBusy || syncPending
                    ? 'Aguardando sincronização do edital.'
                    : currentRemotePlan?.busy
                      ? 'Sincronizando planejamento...'
                      : currentRemotePlan?.message ||
                        'Aguardando sincronização.'}
                {currentRemotePlan?.loaded &&
                  currentRemotePlan.revision > 0 && (
                    <div>
                      Última revisão remota:
                      {' '}{currentRemotePlan.revision}
                    </div>
                )}
              </div>

              <div className="border-t border-sky-400/20 pt-3 space-y-2">
                <div className="text-xs text-sky-200/70">
                  Sincronização do planejamento
                </div>

                {!edict.remoteId && (
                  <p className="text-xs">
                    Sincronize primeiro o edital.
                  </p>
                )}

                <div className="flex flex-wrap gap-2">
                  <DSButton
                    type="button"
                    className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                    disabled={
                      !edict.remoteId ||
                      currentRemotePlan?.busy ||
                      dirty || remoteBusy || syncPending
                    }
                    onClick={loadRemotePlanning}
                  >
                    Carregar da nuvem
                  </DSButton>

                  <DSButton
                    type="button"
                    className="ds-primary"
                    disabled={
                      !edict.remoteId ||
                      !weeklyValid ||
                      !currentRemotePlan?.loaded ||
                      currentRemotePlan.busy ||
                      dirty || remoteBusy || syncPending
                    }
                    onClick={saveRemotePlanning}
                  >
                    Salvar na nuvem
                  </DSButton>
                </div>

                {currentRemotePlan?.message && (
                  <p role="status" className="text-xs">
                    {currentRemotePlan.message}
                  </p>
                )}

                <p className="text-xs text-sky-200/60">
                  O planejamento é consultado automaticamente.
                  Alterações válidas são sincronizadas após uma breve pausa.
                  Os botões permanecem disponíveis para recuperação.
                </p>
              </div>

            </div></div>
            <div className="space-y-3">
              <div style={{display:edictView==='planning'?undefined:'none'}}>
              <details className="border-t border-sky-400/20 pt-3 space-y-3">
                <summary className="cursor-pointer text-sm font-semibold">
                  Atividades realizadas
                </summary>

                <div className="space-y-3 pt-2">
                  <p className="text-xs text-sky-200/70">
                    Registre aqui estudos realizados fora do aplicativo.
                    O tempo registrado reduz a disponibilidade restante
                    de hoje, sem alterar automaticamente seu desempenho
                    ou marcar tópicos como dominados.
                  </p>

                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <div className="text-xs text-sky-200/60">
                        Tempo registrado hoje
                      </div>
                      {formatActivityTime(completedToday * 60)}
                    </div>

                    <div>
                      <div className="text-xs text-sky-200/60">
                        Tempo restante hoje
                      </div>
                      {weeklyValid
                        ? Math.max(
                            0,
                            Math.floor(Number(weekly[today.getDay()]) - completedToday)
                          ) + ' min'
                        : 'Não informado'}
                    </div>
                  </div>

                  {linkedTask?.key === activityKey && <div className="text-xs space-y-1"><strong>Sessão vinculada: {linkedTask.subject} · {linkedTask.minutes} min</strong><p>Registre somente tempo ainda não contabilizado. Não repita sessões automáticas.</p><DSButton type="button" disabled={externalBusy} onClick={()=>setLinkedTask(null)}>Desvincular</DSButton></div>}
                  <label className="block text-xs">
                    Atividade
                    <DSSelect
                      className={field}
                      value={externalType}
                      disabled={externalBusy}
                      onChange={e => setExternalType(e.target.value)}
                    >
                      {Object.entries(activityLabels).map(([key, label]) => (
                        <option key={key} value={key}>{label}</option>
                      ))}
                    </DSSelect>
                  </label>

                  <label className="block text-xs">
                    Tópico relacionado
                    <DSSelect
                      className={field}
                      value={externalTopic}
                      disabled={externalBusy}
                      onChange={e => setExternalTopic(e.target.value)}
                    >
                      <option value="">Atividade geral</option>
                      {edict.topics.filter(topic=>!linkedTask || linkedTask.key!==activityKey || topic.subject===linkedTask.subject).map(topic => (
                        <option key={topic.id} value={topic.id}>
                          {topic.subject} — {topic.title}
                        </option>
                      ))}
                    </DSSelect>
                  </label>

                  <label className="block text-xs">
                    Minutos efetivamente estudados
                    <DSInput
                      className={field}
                      type="number"
                      min={1}
                      max={1440}
                      value={externalMinutes}
                      disabled={externalBusy}
                      onChange={e => setExternalMinutes(e.target.value)}
                    />
                  </label>

                  <div className="flex flex-wrap gap-2">
                    <DSButton
                      type="button"
                      className="ds-primary"
                      disabled={
                        !edict.remoteId ||
                        !currentActivities?.loaded ||
                        externalBusy ||
                        dirty || remoteBusy || syncPending
                      }
                      onClick={registerExternalActivity}
                    >
                      Registrar atividade
                    </DSButton>

                    <DSButton
                      type="button"
                      className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                      disabled={!edict.remoteId || externalBusy}
                      onClick={loadActivityHistory}
                    >
                      Atualizar histórico
                    </DSButton>
                  </div>

                  {externalMessage && (
                    <p role="status" className="text-xs">
                      {externalMessage}
                    </p>
                  )}

                  {currentActivities?.message && (
                    <p role="alert" className="text-xs text-amber-200">
                      {currentActivities.message}
                    </p>
                  )}

                  {!edict.remoteId && (
                    <p className="text-xs">
                      Sincronize o edital para registrar atividades.
                    </p>
                  )}

                  <details className="space-y-2">
                    <summary className="cursor-pointer text-xs">
                      Histórico recente ({activityRows.length} registros)
                    </summary>

                    {activityRows.slice(0, 30).map(row => (
                      <div
                        key={row.id}
                        className="border-b border-sky-400/15 py-2 text-xs"
                      >
                        <div className="flex justify-between gap-2">
                          <strong>
                            {activityLabels[row.activity_type] || row.activity_type}
                          </strong>
                          <span>{formatActivityTime(activitySeconds(row))}</span>
                        </div>

                        <div className="text-sky-200/60">
                          {row.activity_date.split('-').reverse().join('/')}
                          {' · '}
                          {row.origin === 'external'
                            ? 'Registro externo declarado'
                            : row.origin}
                        </div>

                        {row.topic_id && (
                          <div>
                            {edict.topics.find(t => t.id === row.topic_id)?.title
                              || 'Tópico histórico'}
                          </div>
                        )}
                      </div>
                    ))}
                  </details>
                </div>
              </details></div>

              {calendarMessage && (
                <p role="status" className="text-xs">
                  {calendarMessage}
                </p>
              )}

              {!examValid && (
                <p className="text-xs text-amber-200">
                  Informe uma data futura válida para a prova.
                </p>
              )}

              {weeklyValid && weeklyTotal === 0 && (
                <p className="text-xs">
                  Nenhum período de estudo informado.
                </p>
              )}

              {automaticCalendar.length > 0 && (
                <>
                  <div className="space-y-3" style={{display:edictView==='planning'?undefined:'none'}}>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
                    <div>
                      <div className="text-xs text-sky-200/60">
                        Disponibilidade semanal
                      </div>
                      {Math.floor(weeklyTotal / 60)}h {weeklyTotal % 60}min
                    </div>

                    <div>
                      <div className="text-xs text-sky-200/60">
                        Tempo até a prova
                      </div>
                      {Math.floor(calendarMinutes / 60)}h {calendarMinutes % 60}min
                    </div>

                    <div>
                      <div className="text-xs text-sky-200/60">
                        Dias planejados
                      </div>
                      {automaticCalendar.length}
                    </div>
                  </div>

                                    {/* EDT28_OVERDUE_INDICATORS_V1 */}
                  {calendarRemoteStatus.status && (
                    <div className="space-y-2">
                      <p className="text-xs text-sky-200/70">
                        Calendário: {calendarRemoteStatus.status}
                      </p>

                      {calendarRemoteStatus.conflict && (
                        <div className="rounded-lg border border-amber-400/30 p-3 space-y-2">
                          <p className="text-xs text-amber-200">
                            Existem versões diferentes do calendário.
                            Escolha qual deseja manter.
                            Uma cópia das duas versões será preservada.
                          </p>

                          <div className="flex flex-wrap gap-2">
                            <DSButton
                              type="button"
                              disabled={calendarRemoteStatus.resolving}
                              onClick={() =>
                                calendarRemoteStatus.resolve('local')
                              }
                              className="rounded-lg border border-sky-400/30 px-3 py-2 text-xs disabled:opacity-50" style={{
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '10px 16px',
    margin: '6px',
    minHeight: '42px',
    border: '1px solid rgba(56,189,248,.55)',
    borderRadius: '8px',
    background: 'rgba(14,116,144,.16)'
  }}
                            >
                              Usar versão deste dispositivo
                            </DSButton>

                            <DSButton
                              type="button"
                              disabled={calendarRemoteStatus.resolving}
                              onClick={() =>
                                calendarRemoteStatus.resolve('remote')
                              }
                              className="rounded-lg border border-sky-400/30 px-3 py-2 text-xs disabled:opacity-50" style={{
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '10px 16px',
    margin: '6px',
    minHeight: '42px',
    border: '1px solid rgba(56,189,248,.55)',
    borderRadius: '8px',
    background: 'rgba(14,116,144,.16)'
  }}
                            >
                              Recuperar versão remota
                            </DSButton>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div className="rounded-lg border border-sky-400/15 p-3">
                      <div className="text-xs text-sky-200/60">
                        Saldo histórico em atraso
                      </div>
                      <div className="font-semibold">
                        {formatActivityTime(overdueCalendarMinutes * 60)}
                      </div>
                    </div>

                    <div className="rounded-lg border border-sky-400/15 p-3">
                      <div className="text-xs text-sky-200/60">
                        Capacidade futura disponível
                      </div>
                      <div className="font-semibold">
                        {Math.floor(calendarMinutes / 60)}h{' '}
                        {calendarMinutes % 60}min
                      </div>
                    </div>
                  </div>

                  {/* EDT33_REPROGRAMMING_PANEL_V1 */}
                  <div className="rounded-lg border border-sky-400/20 p-3 space-y-3">

                    <label className="flex items-center gap-2 text-sm cursor-pointer">
                      <DSInput
                        type="checkbox"
                        checked={recoveryEnabled}
                        disabled={prefsSync.conflict || prefsSync.resolving || prefsSync.status.includes("recuperad") || (!recoveryEnabled && (!currentActivities?.loaded || !!calendarRemoteStatus.conflict))}
                        onChange={async (event) => {
                          const enabled = event.target.checked;
                          if (enabled && (!currentActivities?.loaded || calendarRemoteStatus.conflict)) return;
                          const message = enabled
                            ? `Autorizar recuperação automática de atrasos neste edital? Proposta atual: ${formatActivityTime(reprogrammedMinutes * 60)} redistribuídos, ${formatActivityTime(remainingRecoveryMinutes * 60)} ainda pendentes, sem horas adicionais. A regra continuará ativa até ser desmarcada.`
                            : 'Desativar a recuperação automática neste edital?';
                          if (await uiConfirm(message)) toggleRecovery(enabled);
                        }}
                      />

                      Reprogramar automaticamente os atrasos
                    </label>

                    <p className="text-xs text-sky-200/60">
                      Reserva até 30% do tempo diário disponível
                      para recuperar pendências por matéria,
                      sem aumentar a carga horária.
                    </p>

                    {!currentActivities?.loaded && (
                      <p className="text-xs text-amber-200">
                        Aguardando carregamento das atividades.
                      </p>
                    )}

                    <div className="grid grid-cols-2 gap-2 text-xs">

                      <div>
                        <div className="text-sky-200/60">
                          Atrasos por matéria
                        </div>
                        <strong>
                          {formatActivityTime(recoveryDebtMinutes * 60)}
                        </strong>
                      </div>

                      <div>
                        <div className="text-sky-200/60">
                          {recoveryEnabled ? 'Minutos reprogramados' : 'Prévia: minutos a reprogramar'}
                        </div>
                        <strong>
                          {formatActivityTime(reprogrammedMinutes * 60)}
                        </strong>
                      </div>

                      <div>
                        <div className="text-sky-200/60">
                          Saldo não distribuído
                        </div>
                        <strong>
                          {formatActivityTime(remainingRecoveryMinutes * 60)}
                        </strong>
                      </div>

                      <div>
                        <div className="text-sky-200/60">
                          Horas adicionais
                        </div>
                        <strong>0 min</strong>
                      </div>

                      <div>
                        <div className="text-sky-200/60">
                          Atrasos já recuperados
                        </div>
                        <strong className="text-emerald-300">
                          {formatActivityTime(amortizedHistoricalMinutes * 60)}
                        </strong>
                      </div>

                    </div>

                    {historicalDebt.size > 0 && (
                      <details className="text-xs">
                        <summary className="cursor-pointer">
                          Consultar atrasos por matéria
                        </summary>

                        <div className="mt-2 space-y-1">
                          {Array.from(
                            historicalDebt.entries()
                          ).map(([subject, minutes]) => (
                            <div
                              key={subject}
                              className="flex justify-between gap-2"
                            >
                              <span>{subject}</span>
                              <span>
                                {minutes} min
                              </span>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}

                  </div>

                  {/* EDT32_RECOVERY_CAPACITY_V1 */}
                  {overdueCalendarMinutes > 0 && (
                    <div className="rounded-lg border border-amber-400/20 p-3 space-y-3">

                      <div className="text-sm font-semibold text-amber-200">
                        Recuperação de atrasos
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">

                        <div>
                          <div className="text-sky-200/60">
                            Dias com pendências
                          </div>
                          <div className="font-semibold">
                            {overdueCalendarDays.length}
                          </div>
                        </div>

                        <div>
                          <div className="text-sky-200/60">
                            Saldo histórico
                          </div>
                          <div className="font-semibold">
                            {formatActivityTime(overdueCalendarMinutes * 60)}
                          </div>
                        </div>

                        <div>
                          <div className="text-sky-200/60">
                            Limite teórico de recuperação
                          </div>
                          <div className="font-semibold">
                            {formatActivityTime(recoverableOverdueMinutes * 60)}
                          </div>
                        </div>

                        <div>
                          <div className="text-sky-200/60">
                            Saldo acima da capacidade
                          </div>
                          <div className="font-semibold">
                            {formatActivityTime(uncoveredOverdueMinutes * 60)}
                          </div>
                        </div>

                      </div>

                      <details className="text-xs">
                        <summary className="cursor-pointer text-sky-200">
                          Consultar dias atrasados
                        </summary>

                        <div className="mt-2 space-y-1">
                          {overdueCalendarDays.map(day => (
                            <div
                              key={day.date}
                              className="flex justify-between gap-2 rounded border border-sky-400/10 p-2"
                            >
                              <span>
                                {day.date.split('-').reverse().join('/')}
                              </span>

                              <span>
                                {formatActivityTime(day.remaining * 60)} pendentes
                              </span>
                            </div>
                          ))}
                        </div>
                      </details>

                      <p className="text-xs text-sky-200/60">
                        A capacidade indicada não representa tarefas
                        já reprogramadas. Os horários disponíveis
                        e os dias de descanso permanecem preservados.
                      </p>

                    </div>
                  )}

                  </div>
                  {!completeWeights && (
                    <p className="text-xs text-amber-200">
                      Distribuição provisória: pesos oficiais incompletos.
                    </p>
                  )}

                  <p className="text-xs text-sky-200/70">
                    Projeção recalculada conforme os dados atuais.
                    As atividades futuras poderão mudar. A prioridade considera tópicos pendentes, revisões, pesos disponíveis e erros; a influência dos erros aumenta até cinco tentativas por matéria.
                  </p>

                  {automaticCalendar.length === 730 && (
                    <p className="text-xs text-amber-200">
                      Projeção limitada a 730 dias.
                    </p>
                  )}

                  {edictView === 'calendar' && <div className="space-y-3 min-w-0">
                    <div className="flex flex-wrap gap-2">{([['month','Mensal'],['week','Semanal'],['day','Diário']] as const).map(([v,l])=><DSButton key={v} type="button" aria-pressed={calendarMode===v} className={'ds-control-action '+(calendarMode===v?'bg-sky-600/30':'')} onClick={()=>setCalendarMode(v)}>{l}</DSButton>)}<DSButton type="button" onClick={()=>setSelectedDate(calendarTodayKey)}>Hoje</DSButton></div>
                    <div className="flex items-center justify-between gap-2"><DSButton type="button" aria-label="Anterior" onClick={()=>moveCalendar(-1)}>‹</DSButton><strong className="text-sm text-center">{cursorDate.toLocaleDateString('pt-BR',{month:'long',year:'numeric'})}</strong><DSButton type="button" aria-label="Próximo" onClick={()=>moveCalendar(1)}>›</DSButton></div>
                    {calendarMode!=='day' && <div className="grid grid-cols-7 gap-1 min-w-0">
                      {['D','S','T','Q','Q','S','S'].map((v,i)=><span key={i} className="text-center text-xs opacity-70">{v}</span>)}
                      {gridDays.map(d=>{const key=localDateKey(d);const plan=calendarByDate.get(key);return <button key={key} type="button" aria-label={d.toLocaleDateString('pt-BR')+(plan?` — ${plan.minutes} min`: '')} aria-pressed={key===activeDate} onClick={()=>setSelectedDate(key)} className={'min-w-0 rounded-lg border p-1 text-center text-xs '+(key===activeDate?'border-sky-400 bg-sky-600/30':'border-sky-400/15')+(d.getMonth()!==cursorDate.getMonth()?' opacity-50':'')}><span className="block">{d.getDate()}</span><span className="block text-[10px]">{plan?plan.minutes?`${plan.minutes}m`:'—':' '}</span><span className="flex justify-center gap-0.5">{plan?.tasks.slice(0,5).map((t,i)=><span key={t.id} className="rounded-full" style={{width:5,height:5,background:['#4779C4','#239A89','#D29A43'][i%3]}}/>)}</span></button>;})}
                    </div>}
                  </div>}
                  <div className="space-y-2" style={{display:edictView==='settings'? 'none':undefined}}>
                    <h3 className="text-sm font-semibold">{edictView==='calendar'?'Sessões da data selecionada':'Estudos de hoje'}</h3>
                    {!visibleCalendar.length && <p className="text-xs">Sem projeção para esta data.</p>}
                    {edictView === 'calendar' && currentActivities?.loaded && (
                      <div className="text-xs space-y-1">
                        <strong>Atividades registradas na data</strong>
                        {activityRows.filter(row => row.activity_date === activeDate && ['completed','partial'].includes(row.status)).length === 0 ? <p>Nenhuma atividade registrada na consulta atual.</p> : <p>{formatActivityTime(activityRows.filter(row => row.activity_date === activeDate && ['completed','partial'].includes(row.status)).reduce((sum,row)=>sum+activityMinutes(row),0)*60)} registrados no edital. Este total não confirma a conclusão de uma sessão planejada.</p>}
                      </div>
                    )}
                    {visibleCalendar.map(day => (
                      <details
                        key={day.date}
                        open={true}
                        className="border-b border-sky-400/15 py-2"
                      >
                        <summary className="cursor-pointer text-sm">
                          {day.date.split('-').reverse().join('/')}
                          {' · '}
                          {day.minutes ? `${day.minutes} min` : 'Descanso'}
                        </summary>

                        {day.minutes > 0 && !day.tasks.length && (
                          <p className="text-xs py-2">
                            Nenhuma prioridade identificada.
                          </p>
                        )}

                        {day.minutes > 0 && <div className="flex h-2 overflow-hidden rounded my-2" aria-hidden="true">{day.tasks.map((task,i)=><div key={task.id} style={{width:`${task.minutes/day.minutes*100}%`,background:['#4779C4','#239A89','#D29A43'][i%3]}} />)}</div>}
                        {day.tasks.map(task => (
                          <div
                            key={task.subject}
                            className="flex flex-wrap items-center gap-2 py-2"
                          >
                            <span className="rounded-full shrink-0" style={{width:8,height:8,background:['#4779C4','#239A89','#D29A43'][day.tasks.indexOf(task)%3]}}/>
                            <div className="flex-1 min-w-0">
                              <strong className="text-sm break-words">
                                {task.subject}
                              </strong>
                              <p className="text-xs text-sky-200/70">
                                {task.activity}
                              </p>
                              {day.date >= calendarTodayKey ? <p className="text-xs opacity-80">Sugestão: {calendarPriorities.find(item=>item.subject===task.subject)?.nextTopic?.title || 'Revisar conteúdo da matéria'}</p> : null}
                              <p className="text-xs">{taskStatus(task,day.date)} · {formatActivityTime(linkedTaskMinutes(task.id,day.date)*60)} vinculados</p>

                              {(task.recoveryMinutes || 0) > 0 && (
                                <p className="text-xs text-amber-200">
                                  Recuperação de atraso:{' '}
                                  {task.recoveryMinutes} min
                                </p>
                              )}
                            </div>

                            <span className="text-xs">
                              {task.minutes} min
                            </span>

                            {day.date === localDateKey(today) && (
                              <>
                                <DSButton type="button" disabled={!edict.remoteId || !currentActivities?.loaded || externalBusy || dirty || remoteBusy || syncPending} onClick={()=>{
                                  const topic = edict.topics.find(t=>t.subject===task.subject);
                                  if (!topic) return;
                                  setLinkedTask({key:activityKey,id:task.id,subject:task.subject,date:day.date,minutes:calendarHistory.find(d=>d.date===day.date)?.tasks.find(t=>t.id===task.id)?.minutes ?? task.minutes});
                                  setExternalTopic(topic.id); setExternalMinutes(''); setExternalMessage(''); setEdictView('planning');
                                }}>Registrar tempo não contabilizado</DSButton>
                                <DSButton type="button" onClick={()=>onTheory(task.subject,calendarPriorities.find(item=>item.subject===task.subject)?.nextTopic?.title||task.subject)}>Estudar teoria</DSButton>
                                <DSButton type="button" disabled={!edict.topics.some(t=>t.subject===task.subject && (directedLaws.get(t.id)||[]).length>0)} onClick={()=>onLaw(Array.from(new Set(edict.topics.filter(t=>t.subject===task.subject).flatMap(t=>(directedLaws.get(t.id)||[]).map(a=>String(a.id))))))}>Lei seca da matéria</DSButton>
                                <DSButton
                                  type="button"
                                  className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                                  disabled={
                                    !task.pool.length ||
                                    dirty || remoteBusy || syncPending
                                  }
                                  onClick={() => onStudy(task.pool)}
                                >
                                  Estudar
                                </DSButton>

                                <DSButton
                                  type="button"
                                  className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                                  disabled={
                                    !task.reviewPool.length ||
                                    dirty || remoteBusy || syncPending
                                  }
                                  onClick={() => onReview(task.reviewPool)}
                                >
                                  Revisar
                                </DSButton>
                              </>
                            )}
                          </div>
                        ))}
                      </details>
                    ))}
                  </div>

                </>
              )}
            </div>

            <div className="space-y-3" style={{display:edictView==='settings'?undefined:'none'}}>
            <h3 className="text-sm font-semibold">
              Prioridades de estudo por matéria
            </h3>
            {groupWeights && (
              <div className="space-y-2 text-xs">
                <p>Questões por grupo: rateio igualitário dentro do bloco jurídico.
                  Os valores individuais são estimativas de planejamento, não pontuações oficiais.</p>
                <DSButton type="button" className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                  disabled={remoteBusy || syncPending || dirty}
                  onClick={async () => {
                    if (!await uiConfirm('Substituir os pesos de planejamento pelo rateio estimado das questões?')) return;
                    changePlanning({ ...planning, weights: Object.fromEntries(
                      Object.entries(groupWeights).map(([name, value]) => [name, String(value)])
                    ), weightSources: Object.fromEntries(Object.keys(groupWeights).map(name => [name, 'estimated_block'])) });
                  }}>
                  Aplicar rateio estimado das questões por bloco
                </DSButton>
                <p>Total do rateio: {Object.values(groupWeights).reduce((a, b) => a + b, 0)} questões.</p>
              </div>
            )}

            <p className="text-xs text-sky-200/70">
              Pontuações explícitas são identificadas automaticamente.
              Complete ou ajuste somente os valores necessários.
              Campos vazios não recebem pesos oficiais presumidos.
            </p>

            {priorities.map(item => (
              <label
                key={item.subject}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <span>
                  {item.subject}
                  {extractedWeights[item.subject] !== undefined &&
                    planning.weights[item.subject] === undefined && (
                      <small className="block text-sky-200/60">
                        Pontuação identificada no texto
                      </small>
                    )}
                </span>
                <DSInput
                  className="w-24 rounded border border-sky-400/20 bg-transparent p-2"
                  type="number"
                  min={0}
                  step="any"
                  placeholder="Pontos"
                  value={item.rawWeight}
                  onChange={e => changePlanning({
                    ...planning,
                    weightSources: { ...planning.weightSources, [item.subject]: 'manual' },
                    weights: {
                      ...planning.weights,
                      [item.subject]: e.target.value
                    }
                  })}
                />
              </label>
            ))}

            <p className="text-xs text-sky-200/70">
              {completeWeights
                ? 'Distribuição ponderada pelos valores informados.'
                : 'Pesos incompletos: distribuição provisória sem ponderação oficial.'}
            </p>

            <DSButton
              type="button"
              className="ds-primary"
              onClick={savePlanning}
            >
              Salvar planejamento
            </DSButton>
              {/* EDT28_FEEDBACK_V3 */}
              <div role="status" aria-live="polite"
                style={{
                  display: 'block',
                  padding: '12px',
                  marginTop: '10px',
                  border: '1px solid rgba(56,189,248,.45)',
                  borderRadius: '8px',
                  background: 'rgba(14,116,144,.12)'
                }}>
                {!edict.remoteId
                  ? 'Sincronize primeiro o edital.'
                  : dirty || remoteBusy || syncPending
                    ? 'Aguardando sincronização do edital.'
                    : currentRemotePlan?.busy
                      ? 'Sincronizando planejamento...'
                      : currentRemotePlan?.message ||
                        'Aguardando sincronização.'}
                {currentRemotePlan?.loaded &&
                  currentRemotePlan.revision > 0 && (
                    <div>
                      Última revisão remota:
                      {' '}{currentRemotePlan.revision}
                    </div>
                )}
              </div>

            {planningMessage && (
              <p role="status" className="text-xs text-sky-200" style={{ padding: "12px", marginTop: "10px", border: "1px solid #38bdf8", borderRadius: "8px" }}>
                {planningMessage}
              </p>
            )}

            <p className="text-xs text-sky-200/60">
              Planejamento ajustável.
              Não representa previsão de aprovação.
            </p></div>
          </>
        )}
      </DS9SectionBox>
      )}

      {/* EDT_INTERNAL_ACTIVITY_PANEL_V1 */}
      {stage === 'planning' && edictView === 'planning' && !dirty && !revisionProposal && edict.topics.length > 0 && edict.remoteId && (
        <DS9SectionBox className="ds-panel space-y-3">
          <SectionTitle className="text-sm font-semibold">
            Questões respondidas hoje
          </SectionTitle>

          <p className="text-xs opacity-80">
            Dados das respostas registradas e vinculadas
            aos tópicos deste edital.
          </p>

          {currentInternal && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div>
                  Tentativas
                  <strong className="block text-base">
                    {currentInternal.attempts}
                  </strong>
                </div>

                <div>
                  Questões distintas
                  <strong className="block text-base">
                    {currentInternal.questions}
                  </strong>
                </div>

                <div>
                  Aproveitamento
                  <strong className="block text-base">
                    {currentInternal.correct +
                      currentInternal.incorrect > 0
                      ? Math.round(
                          currentInternal.correct * 100 /
                          (
                            currentInternal.correct +
                            currentInternal.incorrect
                          )
                        ) + '%'
                      : '—'}
                  </strong>
                </div>

                <div>
                  Tempo registrado
                  <strong className="block text-base">
                    {internalMinutes} min
                  </strong>
                </div>
              </div>

              {currentInternal.missingDuration > 0 && (
                <p className="text-xs text-amber-300">
                  {currentInternal.missingDuration}
                  {' '}respostas sem duração válida.
                </p>
              )}

              <label className="flex items-start gap-2 text-xs">
                <DSInput
                  type="checkbox"
                  checked={includeInternalTime}
                  disabled={!currentInternal.loaded}
                  onChange={e =>
                    setIncludeInternalTime(e.target.checked)
                  }
                />

                <span>
                  {!currentInternal.loaded && <strong> Aguardando carregamento das respostas. </strong>}
                  Descontar o tempo registrado nas respostas
                  da disponibilidade de hoje. Marque somente
                  se esse tempo não estiver incluído nas
                  atividades externas declaradas.
                </span>
              </label>

              <p className="text-xs opacity-80">
                Atividades registradas: {formatActivityTime(completedToday * 60)}
                {' · '}Tempo interno considerado:
                {' '}{formatActivityTime(consumedInternalMinutes * 60)}
                {' · '}Total considerado:
                {' '}{formatActivityTime(consumedToday * 60)}
              </p>

              <p className="text-xs">
                {currentInternal.message}
              </p>
            </>
          )}

          {!currentInternal && (
            <p className="text-xs opacity-70">
              Aguardando consulta das atividades internas.
            </p>
          )}

          <DSButton
            type="button"
            className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
            disabled={dirty || remoteBusy || syncPending}
            onClick={() => {
              // EDT28_INTERNAL_FEEDBACK_V1
              setInternalActivity(previous =>
                previous ? {
                  ...previous,
                  message: 'Consultando atividades internas...'
                } : previous
              );
              setInternalRefresh(value => value + 1);
            }}
          >
            Atualizar atividades internas
          </DSButton>

          <div className="space-y-3 rounded-lg border border-sky-500/30 p-3">
            <h4 className="font-semibold">
              Vinculação de questões ao edital
            </h4>

            <p className="text-xs opacity-80">
              Confira as correspondências exatas entre as
              matérias e os tópicos antes de confirmar.
            </p>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
              <DSButton
                type="button"
                className="ds-control-action disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "10px 16px",
                  border: "1px solid rgba(56,189,248,0.45)",
                  borderRadius: "8px",
                  backgroundColor: "rgba(14,116,144,0.16)",
                  minHeight: "40px"
                }}
                disabled={linkBusy || dirty || remoteBusy || syncPending}
                onClick={() => void runExactLinks(false)}
              >
                Conferir correspondências
              </DSButton>

              <DSButton
                type="button"
                className="ds-control-action disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "10px 16px",
                  border: "1px solid rgba(56,189,248,0.45)",
                  borderRadius: "8px",
                  backgroundColor: "rgba(14,116,144,0.16)",
                  minHeight: "40px"
                }}
                disabled={
                  linkBusy || dirty || remoteBusy || syncPending ||
                  linkPreview?.edictId !== edict.remoteId ||
                  !linkPreview?.rows.length
                }
                onClick={() => void runExactLinks(true)}
              >
                Confirmar vinculação
              </DSButton>

              <DSButton
                type="button"
                className="ds-control-action disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "10px 16px",
                  border: "1px solid rgba(56,189,248,0.45)",
                  borderRadius: "8px",
                  backgroundColor: "rgba(14,116,144,0.16)",
                  minHeight: "40px"
                }}
                disabled={linkBusy || dirty || remoteBusy || syncPending}
                onClick={() => void recoverLinkedHistory()}
              >
                Recuperar histórico
              </DSButton>
            </div>

            {linkMessage && (
              <p role="status" className="text-sm">
                {linkMessage}
              </p>
            )}

            {linkPreview &&
             linkPreview.edictId === edict.remoteId && (
              <details open>
                <summary>
                  {linkPreview.rows.length} correspondências
                </summary>

                <div className="max-h-64 overflow-y-auto space-y-1">
                  {linkPreview.rows.map(row => (
                    <div
                      key={row.question_id}
                      className="border-b border-white/10 p-2 text-xs"
                    >
                      <strong>{row.subject_name}</strong>
                      {' — '}{row.title}
                      <div className="opacity-60">
                        Questão: {row.question_id}
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>


          {(dirty || remoteBusy || syncPending) && (
            <p className="text-xs text-amber-400">
              {remoteBusy
                ? 'Aguarde a sincronização em andamento.'
                : dirty
                  ? 'Salve as alterações do edital antes de atualizar.'
                  : 'Aguardando sincronização das alterações.'}
            </p>
          )}

          <p className="text-xs opacity-70">
            O planejamento considera o saldo disponível
            de hoje e recalcula a distribuição futura.
            O tempo das respostas não inclui necessariamente
            teoria, leitura ou consulta de legislação.
          </p>
        </DS9SectionBox>
      )}

      {/* EDT_CONFIRMED_SCORE_PANEL_V1 */}
      {stage === 'preview' && edict.remoteId &&
        currentConfirmed?.loaded && (
        <DS9SectionBox className="ds-panel space-y-3">
          <SectionTitle className="text-sm font-semibold">
            Pesos e pontuação oficial
          </SectionTitle>

          <p className="text-xs opacity-80">
            Informe somente valores previstos no edital.
            Campos desconhecidos devem permanecer vazios.
            Registre a página ou trecho que comprova os dados.
          </p>

          <p className="text-xs opacity-80">Esses dados permitem calcular pesos oficiais para planejamento e simulados. Se o edital não informar valores individuais, deixe-os vazios. Estimativas são configuradas em Preferências de estudo.</p>
          <div className="flex flex-wrap gap-2">
            <DSButton type="button" className="ds-control-action" onClick={()=>setScoreExpanded(scoreSubjects)}>Expandir tudo</DSButton>
            <DSButton type="button" className="ds-control-action" onClick={()=>setScoreExpanded([])}>Recolher tudo</DSButton>
          </div>
          {scoreSubjects.map(subject => {
            const score = {
              ...emptyScore,
              ...scoreValues[subject]
            };

            return (
              <div key={subject} className="edt-score space-y-2">
                <DSButton type="button" className="ds-control-action w-full text-left" aria-expanded={scoreExpanded.includes(subject)} onClick={()=>setScoreExpanded(previous=>previous.includes(subject)?previous.filter(name=>name!==subject):[...previous,subject])}>
                  {scoreExpanded.includes(subject)?'▾':'▸'} {subject} · {validScore(score)?'Dados preenchidos':'Dados oficiais incompletos'}
                </DSButton>

                                {scoreRemoteStatus.status && subject === scoreSubjects[0] && (
                  <div className="space-y-2">
                    <p className="text-xs text-sky-200/70">
                      Rascunho remoto: {scoreRemoteStatus.status}
                    </p>

                    {scoreRemoteStatus.conflict && (
                      <div className="rounded-lg border border-amber-400/30 p-3 space-y-2">
                        <p className="text-xs text-amber-200">
                          Foram encontrados rascunhos divergentes.
                          Escolha a versão que deseja utilizar.
                        </p>

                        <div className="flex flex-wrap gap-2">
                          <DSButton
                            type="button"
                            disabled={scoreRemoteStatus.resolving}
                            onClick={() =>
                              scoreRemoteStatus.resolve('local')
                            }
                            className="rounded-lg border border-sky-400/30 px-3 py-2 text-xs disabled:opacity-50" style={{
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '10px 16px',
    margin: '6px',
    minHeight: '42px',
    border: '1px solid rgba(56,189,248,.55)',
    borderRadius: '8px',
    background: 'rgba(14,116,144,.16)'
  }}
                          >
                            Usar versão deste dispositivo
                          </DSButton>

                          <DSButton
                            type="button"
                            disabled={scoreRemoteStatus.resolving}
                            onClick={() =>
                              scoreRemoteStatus.resolve('remote')
                            }
                            className="rounded-lg border border-sky-400/30 px-3 py-2 text-xs disabled:opacity-50" style={{
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '10px 16px',
    margin: '6px',
    minHeight: '42px',
    border: '1px solid rgba(56,189,248,.55)',
    borderRadius: '8px',
    background: 'rgba(14,116,144,.16)'
  }}
                          >
                            Recuperar versão remota
                          </DSButton>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {scoreRecoveryMessage && subject === scoreSubjects[0] && (
                  <p className="text-xs text-sky-200/70">
                    {scoreRecoveryMessage}
                  </p>
                )}

                <div hidden={!scoreExpanded.includes(subject)} className="space-y-2">
                {(extractedScores[subject] || []).length > 0 && (
                  <details className="text-xs space-y-2">
                    <summary className="cursor-pointer text-sky-200">
                      Sugestões extraídas do edital
                      {' '}({extractedScores[subject].length})
                    </summary>

                    {extractedScores[subject].length > 1 && (
                      <p className="text-amber-300">
                        Existem alternativas. Confira o cargo
                        e a tabela correspondente.
                      </p>
                    )}

                    {extractedScores[subject].map(
                      (candidate, index) => (
                        <div
                          key={index}
                          className="border-b border-white/10 py-2 space-y-1"
                        >
                          {candidate.context && (
                            <p>{candidate.context}</p>
                          )}

                          <p>
                            Questões:
                            {' '}{candidate.score.questions || '—'}
                            {' · '}Pontos por questão:
                            {' '}{candidate.score.pointsPerQuestion || '—'}
                            {' · '}Total:
                            {' '}{scoreMaximum(candidate.score)}
                          </p>

                          <p className="opacity-70">
                            {candidate.score.evidence}
                          </p>

                          <DSButton
                            type="button"
                            className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                            disabled={confirmedBusy}
                            onClick={() => importScoreCandidate(
                              subject, candidate.score
                            )}
                          >
                            Preencher campos vazios
                          </DSButton>
                        </div>
                      )
                    )}
                  </details>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {([
                    ['questions', 'Questões'],
                    ['pointsPerQuestion', 'Pontos por questão'],
                    ['maximumPoints', 'Pontuação máxima']
                  ] as [keyof ConfirmedScore, string][]).map(
                    ([key, label]) => (
                      <label key={key} className="text-xs">
                        {label}
                        <DSInput
                          className={field}
                          inputMode="decimal"
                          value={score[key]}
                          disabled={confirmedBusy}
                          onChange={e => changeScore(
                            subject, key, e.target.value
                          )}
                        />
                      </label>
                    )
                  )}
                </div>

                <label className="block text-xs">
                  Página ou trecho do edital
                  <DSInput
                    className={field}
                    value={score.evidence}
                    disabled={confirmedBusy}
                    onChange={e => changeScore(
                      subject, 'evidence', e.target.value
                    )}
                  />
                </label>

                <p className="text-xs opacity-80">
                  {validScore(score)
                    ? 'Pontuação: ' + scoreMaximum(score)
                    : 'Informação incompleta ou inconsistente.'}
                </p>
                </div>
              </div>
            );
          })}

          <p className="text-xs">
            {scoresValid
              ? 'Pontuações prontas para registrar.'
              : 'Confira todas as matérias antes de aplicar pesos.'}
          </p>
        </DS9SectionBox>
      )}

      {stage === 'planning' && edictView === 'settings' && !dirty && !revisionProposal && edict.topics.length > 0 &&
        currentConfirmed?.loaded &&
        confirmedScoresValid && (
        <DS9SectionBox className="ds-panel space-y-2">
          <SectionTitle className="text-sm font-semibold">
            Pontuação oficial conferida
          </SectionTitle>

          <p className="text-xs opacity-80">
            Aplicar substitui os pesos atuais pelos valores
            registrados na conferência. As disponibilidades
            semanais e atividades permanecem preservadas.
          </p>

          <DSButton
            type="button"
            className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
            disabled={
              confirmedBusy || remoteBusy ||
              dirty || syncPending
            }
            onClick={() => {
              const weights = { ...planning.weights };

              for (const subject of scoreSubjects) {
                weights[subject] = String(scoreMaximum({
                  ...emptyScore,
                  ...confirmedScores[subject]
                }));
              }

              changePlanning({
                ...planning,
                weights,
                weightSources: { ...planning.weightSources, ...Object.fromEntries(scoreSubjects.map(subject => [subject, 'confirmed_score'])) }
              });
            }}
          >
            Aplicar pontuações ao planejamento
          </DSButton>
        </DS9SectionBox>
      )}

      {/* EDT_CONFIRMED_REMOTE_PANEL_V1 */}
      {stage === 'preview' && edict.remoteId && (
        <DS9SectionBox className="ds-panel space-y-2">
          <SectionTitle className="text-sm font-semibold">
            Registro da conferência
          </SectionTitle>

          <p className="text-xs opacity-80">
            Confira os metadados na publicação oficial.
            Salve e sincronize o edital antes de registrar
            a conferência. Os candidatos extraídos não são
            considerados pontuações oficiais confirmadas.
          </p>

          <div className="flex flex-wrap gap-2">
            <DSButton
              type="button"
              className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
              disabled={confirmedBusy || remoteBusy}
              onClick={loadConfirmedData}
            >
              Carregar conferência
            </DSButton>

            <DSButton
              type="button"
              className="ds-primary"
              disabled={
                confirmedBusy ||
                !currentConfirmed?.loaded ||
                dirty ||
                remoteBusy ||
                syncPending ||
                busy
              }
              onClick={saveConfirmedData}
            >
              Registrar conferência
            </DSButton>

            <DSButton
              type="button"
              className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
              disabled={
                confirmedBusy ||
                !currentConfirmed?.loaded ||
                dirty || remoteBusy || syncPending || busy
              }
              onClick={recoverConfirmedData}
            >
              Recuperar gravação pendente
            </DSButton>
          </div>

          {currentConfirmed && (
            <p className="text-xs" role="status">
              Versão {currentConfirmed.revision} —
              {' '}{currentConfirmed.message}
            </p>
          )}

          {currentConfirmed?.revision ? (
            <details>
              <summary className="text-xs cursor-pointer">
                Consultar dados registrados
              </summary>
              <pre className="text-xs whitespace-pre-wrap break-all max-h-64 overflow-auto">
                {JSON.stringify(
                  currentConfirmed.document, null, 2
                )}
              </pre>
            </details>
          ) : null}
        </DS9SectionBox>
      )}

            {stage === 'preview' && (
        <div className="flex justify-end">
          <DSButton
            type="button"
            className="ds-control-action ds-control-danger transition disabled:opacity-50"
            disabled={busy || remoteBusy}
            onClick={requestClearImport}
          >
            Limpar importação
          </DSButton>
{clearImportPending && (
                <div
                  role="alert"
                  className="basis-full rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-3"
                >
                  <p className="text-sm text-amber-200">
                    Limpar a importação e o rascunho ativo?
                    Os editais confirmados permanecerão no Supabase.
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <DSButton
                      type="button"
                      className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                      disabled={busy || remoteBusy}
                      onClick={executeClearImport}
                    >
                      Confirmar limpeza
                    </DSButton>

                    <DSButton
                      type="button"
                      className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                      onClick={() => setClearImportPending(false)}
                    >
                      Cancelar
                    </DSButton>
                  </div>
                </div>
              )}
        </div>
      )}

            {stage === 'preview' && edict.topics.length > 0 && (
        <div className="flex flex-wrap justify-end gap-2">
          <DSButton
            type="button"
            className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
            disabled={busy || remoteBusy}
            onClick={exportEdictConference}
          >
            Exportar edital para conferência
          </DSButton>
        </div>
      )}

      {/* EDT_CONTEST_REVIEW_PANEL_V1 */}
      {(stage === 'import' || stage === 'preview') &&
        edict.raw.trim() && (
        <DS9SectionBox className="ds-panel space-y-3">
          <SectionTitle className="text-sm font-semibold">
            Dados identificados no documento
          </SectionTitle>

          <p className="text-xs text-sky-200/70">
            Extração textual preliminar. A identificação não
            comprova a autenticidade do documento.
            Confira os dados na publicação oficial.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {([
              ['Instituição', contestData.institutions],
              ['Banca', contestData.boards],
              ['Cargos identificados', contestData.positions],
              ['Data da prova', contestData.examDates],
              ['Publicação', contestData.publicationDates],
              ['Total de questões', contestData.questionCounts],
              ['Pontua\u00e7\u00e3o m\u00e1xima declarada', contestData.totalPoints],
              ['Pontua\u00e7\u00e3o objetiva', contestData.objectivePoints],
              ['Pontua\u00e7\u00e3o discursiva', contestData.essayPoints],

            ] as [string, string[]][]).map(([label, values]) => (
              <div key={label} className="text-xs">
                <strong>{label}</strong>
                <p className="mt-1">
                  {values.length
                    ? values.join(' / ')
                    : 'Não identificado'}
                </p>
                {values.length > 1 && (
                  <p className="text-amber-300">
                    Confira as alternativas.
                  </p>
                )}
              </div>
            ))}
          </div>

          {contestData.distribution.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">
                Distribui&ccedil;&atilde;o das quest&otilde;es
              </h3>

              <div className="overflow-x-auto rounded-lg border border-sky-400/20">
                <table className="w-full text-xs">
                  <thead className="bg-sky-500/10">
                    <tr>
                      <th className="text-left p-3">Grupo</th>
                      <th className="text-right p-3">Quest&otilde;es</th>
                    </tr>
                  </thead>

                  <tbody>
                    {contestData.distribution.map((entry, index) => {
                      const split = entry.lastIndexOf(':');

                      return (
                        <tr
                          key={index}
                          className="border-t border-sky-400/10"
                        >
                          <td className="p-3">
                            {entry.slice(0, split)}
                          </td>
                          <td className="p-3 text-right font-semibold">
                            {entry.slice(split + 1).trim()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>

                  <tfoot className="border-t border-sky-400/20">
                    <tr>
                      <td className="p-3 font-semibold">Total identificado</td>
                      <td className="p-3 text-right font-semibold">
                        {contestData.distribution.reduce(
                          (sum, entry) =>
                            sum + (Number(entry.slice(entry.lastIndexOf(':') + 1)) || 0),
                          0
                        )}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <p className="text-xs text-sky-200/70">
                Quantidades compartilhadas por grupo n&atilde;o
                representam pesos individuais por disciplina.
              </p>
            </div>
          )}

          {contestData.positions.length > 0 && (
            <label className="block text-xs">
              Cargo selecionado
              <DSSelect
                className={field}
                value={edict.positionName || ''}
                disabled={remoteBusy || busy}
                onChange={e => update({
                  ...edict,
                  positionName: e.target.value
                })}
              >
                <option value="">Selecione</option>
                {Array.from(new Set([
                  ...contestData.positions,
                  ...(edict.positionName ? [edict.positionName] : [])
                ])).map(position => (
                  <option key={position} value={position}>
                    {position}
                  </option>
                ))}
              </DSSelect>
            </label>
          )}

          <DSButton
            type="button"
            className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
            disabled={remoteBusy || busy}
            onClick={applyContestMetadata}
          >
            Preencher dados identificados
          </DSButton>


        </DS9SectionBox>
      )}

      {revisionProposal && stage === 'preview' && (
        <DS9SectionBox className="ds-panel space-y-3">
          <SectionTitle className="text-sm font-semibold">
            Conferência da atualização
          </SectionTitle>

          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div>
              <strong>{revisionProposal.retained}</strong>
              <p>Correspondentes</p>
            </div>
            <div>
              <strong>{revisionProposal.added}</strong>
              <p>Novos</p>
            </div>
            <div>
              <strong>{revisionProposal.absent.length}</strong>
              <p>Não encontrados</p>
            </div>
          </div>

          <p className="text-xs text-amber-200">
            Os tópicos não encontrados serão mantidos.
            Nenhuma exclusão automática será realizada.
          </p>

          <details className="rounded-lg border border-sky-400/20 p-3">
            <summary className="cursor-pointer text-sm text-sky-300">
              Visualizar conteudo da proposta
              {' (' + revisionProposal.topics.length + ')'}
            </summary>

            <div className="max-h-96 overflow-auto mt-3 space-y-2">
              {revisionProposal.topics.map(topic => (
                <div
                  key={topic.id}
                  className="border-b border-slate-700 pb-2"
                >
                  <p className="text-xs font-semibold text-sky-300">
                    {topic.subject}
                  </p>
                  <p className="text-sm">
                    {topic.title}
                  </p>
                </div>
              ))}
            </div>
          </details>

          <details>
<summary className="text-xs cursor-pointer">
              Tópicos anteriores preservados
            </summary>
            {revisionProposal.absent.map(topic => (
              <p key={topic.id} className="text-xs mt-1">
                {topic.subject} — {topic.title}
              </p>
            ))}
          </details>

          <div className="flex flex-wrap gap-2">
            <DSButton
              type="button"
              className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
              onClick={() => setRevisionProposal(null)}
            >
              Cancelar proposta
            </DSButton>

            <DSButton
              type="button"
              className="ds-primary"
              disabled={remoteBusy || busy}
              onClick={() => {
                if (revisionProposal.base !== edict) {
                  setRevisionProposal(null);
                  setError(
                    'O edital mudou. Gere novamente a proposta.'
                  );
                  return;
                }

                try {
                  preserveLocalSnapshot(edict);

                  if (edict.remoteId) {
                    const baseRevision =
                      edict.remoteRevision ?? 0;

                    if (
                      !Number.isSafeInteger(baseRevision) ||
                      baseRevision < 1
                    ) {
                      throw new Error(
                        'Sincronize o edital original primeiro.'
                      );
                    }

                    const pendingKey =
                      revisionPendingKey(edict.remoteId);

                    if (localStorage.getItem(pendingKey)) {
                      throw new Error(
                        'Já existe uma retificação pendente.'
                      );
                    }

                    localStorage.setItem(
                      pendingKey,
                      JSON.stringify({
                        id: edict.remoteId,
                        baseRevision,
                        approvedAt: new Date().toISOString(),
                        previousTopics: edict.topics,
                        proposedTopics: revisionProposal.topics,
                        approvedDocument: {
                          ...edict,
                          topics: revisionProposal.topics
                        }
                      })
                    );
                  }

                  update({
                    ...edict,
                    topics: revisionProposal.topics
                  });

                  setRevisionProposal(null);
                  setError('');
                  setMessage(
                    'Atualização incorporada. Confira e salve.'
                  );
                } catch (error) {
                  setError(
                    error instanceof Error
                      ? error.message
                      : 'Não foi possível preservar a retificação.'
                  );
                }
              }}
            >
              Incorporar atualização
            </DSButton>
          </div>
        </DS9SectionBox>
      )}

      {dirty && (
        <p className="text-xs text-amber-300">
          Alterações não salvas.
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}

      {message && (
        <p role="status" className="text-xs text-sky-200">
          {message}
        </p>
      )}

            {/* EDT36A17_EMPTY_STATE */}
      {stage !== 'import' && !edict.topics.length && (
        <DS9SectionBox className="ds-panel space-y-3">
          <h3 className="text-sm font-semibold text-sky-200">
            Edital aguardando verticaliza&ccedil;&atilde;o
          </h3>

          <p className="text-xs leading-relaxed text-slate-300">
            Voc&ecirc; pode consultar as funcionalidades
            desta aba. Os indicadores dependentes de
            t&oacute;picos permanecer&atilde;o vazios
            at&eacute; a gera&ccedil;&atilde;o do edital.
          </p>

          <DSButton
            type="button"
            className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
            disabled={busy || remoteBusy}
            onClick={() => {
              setError('');
              setStage('import');
            }}
          >
            Voltar para importa&ccedil;&atilde;o
          </DSButton>
        </DS9SectionBox>
      )}

{stage === 'import' && (
        <DS9SectionBox className="ds-panel space-y-3">
          <fieldset
            disabled={remoteBusy || busy || Boolean(initial.error)}
            className="min-w-0 w-full space-y-3"
          >
            <label className="block text-sm">
              Nome do edital
              <DSInput
                className={field}
                value={edict.name}
                onChange={e =>
                  update({ ...edict, name: e.target.value })
                }
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {metadataFields.map(([name, label, type]) => (
                <label key={name} className="block text-xs">
                  {label}
                  <DSInput
                    type={type}
                    className={field}
                    value={edict[name] || ''}
                    onChange={e => update({
                      ...edict,
                      [name]: e.target.value
                    })}
                  />
                </label>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="ds-control-action inline-flex items-center justify-center !bg-emerald-600 !text-white !border-emerald-500 hover:!bg-emerald-700 cursor-pointer">
                <span>
                  {busy ? 'Carregando arquivo...' : 'Selecionar PDF ou TXT'}
                </span>

                <DSInput
                  type="file"
                  accept=".pdf,.txt,application/pdf,text/plain"
                  disabled={busy || remoteBusy}
                  className="sr-only"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void importFile(file);
                  }}
                />
              </label>

              <DSButton
                type="button"
                className="ds-control-action ds-control-danger transition disabled:opacity-50"
                disabled={
                  busy || remoteBusy ||
                  (!edict.raw && !edict.source && !edict.topics.length)
                }
                onClick={requestClearImport}
              >
                Limpar importação
              </DSButton>
{clearImportPending && (
                <div
                  role="alert"
                  className="basis-full rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-3"
                >
                  <p className="text-sm text-amber-200">
                    Limpar a importação e o rascunho ativo?
                    Os editais confirmados permanecerão no Supabase.
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <DSButton
                      type="button"
                      className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                      disabled={busy || remoteBusy}
                      onClick={executeClearImport}
                    >
                      Confirmar limpeza
                    </DSButton>

                    <DSButton
                      type="button"
                      className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-2 py-1.5 text-xs whitespace-normal min-w-0 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                      onClick={() => setClearImportPending(false)}
                    >
                      Cancelar
                    </DSButton>
                  </div>
                </div>
              )}

              <span className="text-xs text-sky-200/70">
                <span className="block break-all">{edict.source || 'Nenhum arquivo selecionado'}
                </span>
                {edict.raw.trim() && (
                  <span className="block mt-1 text-xs text-emerald-400">
                    {edict.raw.trim().length.toLocaleString('pt-BR')}
                    {' caracteres extraidos'}
                  </span>
                )}
              </span>
            </div>

            <label className="block text-sm">
              Conteúdo programático
              <DSTextarea
                className={field}
                rows={12}
                value={programView.text}
                readOnly={programView.isolated}
                placeholder={
                  'Direito Constitucional\n' +
                  '1 Direitos fundamentais\n' +
                  '1.1 Direitos individuais\n' +
                  '1.2 Direitos sociais'
                }
                onChange={e => update({
                  ...edict,
                  raw: e.target.value,
                  source: 'Texto editado manualmente'
                })}
              />
            </label>

            {programView.isolated && (
              <details className="ds-panel space-y-2">
                <summary className="cursor-pointer text-xs">
                  Consultar documento integral
                </summary>

                <DSTextarea
                  className={field}
                  rows={12}
                  value={edict.raw}
                  readOnly
                />
              </details>
            )}


            <p className="text-xs text-sky-200/70">
              Disciplinas conhecidas e numeração hierárquica
              são reconhecidas localmente. Confira a extração.
            </p>

            <div className="space-y-3">

              <DSButton
                type="button"
                className="ds-primary"
                disabled={
                  busy ||
                  remoteBusy ||
                  !edict.raw.trim()
                }
                onClick={generateIndependentEdict}
              >
                Gerar novo edital verticalizado
              </DSButton>
          <DSButton
            type="button"
            className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-2 py-1.5 text-xs whitespace-normal min-w-0 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
            disabled={busy || remoteBusy || !edict.raw.trim()}
            onClick={generateLocalPreview}
          >
            Gerar pr&eacute;via sem IA
          </DSButton>

          {localPreview !== null && (
            <div className="w-full basis-full space-y-3 rounded-xl border border-sky-400/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  Conte&uacute;do preliminar
                </h3>

                <DSButton
                  type="button"
                  className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-2 py-1.5 text-xs whitespace-normal min-w-0 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                  onClick={() => setLocalPreview(null)}
                >
                  Fechar
                </DSButton>
              </div>

              <p className="text-xs text-amber-300">
                Extra&ccedil;&atilde;o local sem valida&ccedil;&atilde;o da IA.
                Pode conter omiss&otilde;es ou classifica&ccedil;&otilde;es incorretas.
                Nenhum edital confirmado foi alterado.
              </p>

              <div className="text-sm">
                {new Set(localPreview.map(t => t.subject)).size}
                {' disciplinas | '}
                {localPreview.length}
                {' t\u00f3picos identificados'}
              </div>

              {Array.from(
                new Set(localPreview.map(t => t.subject))
              ).map(subject => {
                const items = localPreview.filter(
                  t => t.subject === subject
                );

                return (
                  <details
                    key={subject}
                    className="rounded-lg border border-sky-400/20 p-3"
                  >
                    <summary className="cursor-pointer font-medium text-sm">
                      {subject} ({items.length})
                    </summary>

                    <div className="mt-3 space-y-2">
                      {items.map((topic, index) => (
                        <div
                          key={topic.id || index}
                          className="text-xs leading-relaxed border-b border-sky-400/10 pb-2"
                          style={{
                            paddingLeft: topic.parentId ? 16 : 0
                          }}
                        >
                          {topic.title}
                        </div>
                      ))}
                    </div>
                  </details>
                );
              })}
            </div>
          )}

              {edict.topics.length > 0 && (
                <div className="space-y-2">
                  <DSButton
                    type="button"
                    className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-2 py-1.5 text-xs whitespace-normal min-w-0 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                    disabled={
                      busy ||
                      remoteBusy ||
                      !edict.raw.trim()
                    }
                    onClick={verticalize}
                  >
                    Analisar retificacao do edital atual
                  </DSButton>

                  <p className="text-xs text-slate-400">
                    Use retificacao somente para atualizar
                    o mesmo concurso.
                  </p>
                </div>
              )}

            </div>
          </fieldset>
        </DS9SectionBox>
      )}

      {(stage === 'preview' || (stage === 'tracking' && !dirty && !revisionProposal && edict.topics.length > 0)) && (
        <DS9SectionBox className="ds-panel space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              {stage === 'preview'
                ? 'Conferência do conteúdo'
                : 'Acompanhamento por matéria'}
            </h2>

            <div className="flex flex-wrap gap-2">
              <DSButton
                type="button"
                className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-2 py-1.5 text-xs whitespace-normal min-w-0 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                onClick={() => setCollapsed([])}
              >
                Expandir tudo
              </DSButton>

              <DSButton
                type="button"
                className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-2 py-1.5 text-xs whitespace-normal min-w-0 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                onClick={() => setCollapsed(groups)}
              >
                Recolher tudo
              </DSButton>
            </div>
          </div>

          <p className="text-xs opacity-80">A caixa ao lado do tópico registra seu progresso manual. Questões, acertos e revisões dependem de vínculos e respostas registradas. Sem questões vinculadas, os botões de questões ficam indisponíveis.</p>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_180px] gap-2">
            <DSInput
              className={field}
              placeholder="Buscar matéria ou tópico"
              aria-label="Buscar matéria ou tópico"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />

            <DSSelect
              className={field}
              value={filter}
              aria-label="Filtrar tópicos"
              onChange={e => setFilter(e.target.value)}
            >
              <option value="all">Todos</option>
              <option value="pending">Pendentes</option>
              <option value="done">Estudados</option>
            </DSSelect>
          </div>

          {stage === 'preview' && (
            <div className="text-xs text-sky-200/70">
              {groups.length} matérias · {total} tópicos ·
              {' '}{unclassified} a classificar ·
              {' '}{duplicateCount} possíveis duplicidades
            </div>
          )}

          <fieldset
            disabled={remoteBusy || busy || Boolean(initial.error)}
            className="space-y-3"
          >
            {groups.map(subject => {
              const group = edict.topics.filter(
                t => t.subject === subject
              );

              const visible = orderedTopics(group).filter(matches);

              if (!visible.length) return null;

              const groupLeaves = group.filter(t =>
                !group.some(child => child.parentId === t.id)
              );
              const completed = groupLeaves.filter(t => t.done).length;
              const closed = collapsed.includes(subject);

              return (
                <div
                  key={subject}
                  className="min-w-0 w-full rounded-lg border border-sky-400/20"
                >
                  <DSButton
                    type="button"
                    aria-expanded={!closed}
                    className="w-full min-w-0 rounded-t-lg px-3 py-3 text-left bg-sky-950/30"
                    onClick={() => setCollapsed(
                      closed
                        ? collapsed.filter(s => s !== subject)
                        : [...collapsed, subject]
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                      <span>{closed ? '▸' : '▾'}</span>
                      <strong className="flex-1 min-w-0 break-words text-sm">
                        {subject || 'A classificar'}
                      </strong>

                      <span className="shrink-0 ml-auto text-xs text-sky-200/75">
                        {completed}/{groupLeaves.length}
                        {' · '}
                        {percent(completed, groupLeaves.length)}%
                      </span>
                    </div>

                    <div className="mt-2">
                      <Progress
                        value={percent(completed, groupLeaves.length)}
                      />
                    </div>
                  </DSButton>

                  {/* EDT_ACADEMIC_INLINE_V1 */}
                  {stage === 'tracking' && !closed &&
                    academic.filter(item =>
                      item.subject === subject
                    ).map(item => (
                      <div
                        key={item.subject}
                        className="min-w-0 px-3 py-3 border-b border-sky-400/15 space-y-3"
                      >
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center min-w-0">
                          {[
                            ['Questões', item.pool.length],
                            ['Respondidas', item.answered],
                            ['Acertos', item.totalAttempts
                              ? Math.round(
                                  item.correct * 100 /
                                  item.totalAttempts
                                ) + '%'
                              : 'Sem histórico'],
                            ['Revisões', item.due]
                          ].map(([label, value]) => (
                            <div key={label} className="min-w-0 break-words rounded-md border border-sky-400/10 px-2 py-2">
                              <div className="text-xs text-sky-200/70">
                                {label}
                              </div>
                              <strong className="text-sm">
                                {value}
                              </strong>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <DSButton
                            type="button"
                            className="ds-primary"
                            disabled={
                              !item.pool.length ||
                              dirty ||
                              remoteBusy ||
                              syncPending
                            }
                            onClick={() => onStudy(item.pool)}
                          >
                            Estudar matéria
                          </DSButton>

                          <DSButton
                            type="button"
                            className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-2 py-1.5 text-xs whitespace-normal min-w-0 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                            disabled={
                              !dueQuestions(item.pool).length ||
                              dirty || remoteBusy || syncPending
                            }
                            onClick={() => onReview(dueQuestions(item.pool))}
                          >
                            Revisar ({dueQuestions(item.pool).length})
                          </DSButton>

                          {!item.pool.length && (
                            <span className="text-xs text-sky-200/60">
                              Sem questões correspondentes
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-sky-200/60">
                          Desempenho registrado nas questões vinculadas a esta matéria.
                        </p>
                      </div>
                    ))
                  }

                  {!closed && (
                    <div className="min-w-0 space-y-2 p-2 sm:p-3">
                      {visible.map(topic => (
                        <div
                          key={topic.id}
                          className="min-w-0 rounded-md border border-sky-400/15 p-3"
                          style={{
                            borderLeftWidth: depth(topic) > 0 ? 3 : 1
                          }}
                        >
                          {editing === topic.id ? (
                            <div className="space-y-2">
                              <DSInput
                                className={field}
                                aria-label="Matéria"
                                value={topic.subject}
                                onChange={e => editTopic(
                                  topic.id,
                                  {
                                    subject: e.target.value,
                                    parentId: undefined
                                  }
                                )}
                              />

                              <DSTextarea
                                className={field}
                                rows={2}
                                aria-label="Tópico"
                                value={topic.title}
                                onChange={e => editTopic(
                                  topic.id,
                                  { title: e.target.value }
                                )}
                              />

                              <div className="flex flex-wrap gap-2">
                                <DSButton
                                  type="button"
                                  className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-2 py-1.5 text-xs whitespace-normal min-w-0 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                                  onClick={() => setEditing(null)}
                                >
                                  Finalizar edição
                                </DSButton>

                                <DSButton
                                  type="button"
                                  className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-2 py-1.5 text-xs whitespace-normal min-w-0 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                                  onClick={() =>
                                    addTopic(topic.subject, topic.id)
                                  }
                                >
                                  Adicionar subtópico
                                </DSButton>

                                <DSButton
                                  type="button"
                                  className="ds-control-action ds-control-danger"
                                  onClick={() => removeTopic(topic)}
                                >
                                  Remover
                                </DSButton>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2">
                                <DSInput
                                  type="checkbox"
                                  className="mt-1 shrink-0 accent-sky-500"
                                  checked={topic.done}
                                  aria-label={`Estudado: ${topic.title}`}
                                  onChange={() => markTopic(topic)}
                                />

                                <span className="min-w-0 break-words text-sm leading-relaxed" style={{ overflowWrap: 'anywhere' }}>
                                  {depth(topic) > 0 && '↳ '}
                                  {topic.title || 'Novo tópico'}
                                </span>

                                <DSButton
                                  type="button"
                                  className="shrink-0 rounded border border-sky-400/20 px-2 py-1 text-xs text-sky-300"
                                  onClick={() => setEditing(topic.id)}
                                >
                                  Editar
                                </DSButton>
                              </div>

                              {stage === 'tracking' && (
                                <div className="min-w-0 pt-3 space-y-2">
                                  <div className="grid min-w-0 grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 text-xs">
                                    <span className="col-span-2 min-w-0 text-sky-200/70 sm:basis-full">
                                      {(directedTopics.get(topic.id) || []).length}
                                      {' '}questões correspondentes
                                    </span>

                                    <DSButton
                                      type="button"
                                      className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-2 py-1.5 text-xs whitespace-normal min-w-0 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                                      disabled={
                                        !(directedTopics.get(topic.id) || []).length ||
                                        dirty || remoteBusy || syncPending
                                      }
                                      onClick={() => onStudy(
                                        directedTopics.get(topic.id) || []
                                      )}
                                    >
                                      Questões do tópico
                                    </DSButton>
                                    <DSButton type="button" onClick={()=>onTheory(topic.subject,topic.title)}>Estudar teoria</DSButton>

                                    <DSButton
                                      type="button"
                                      className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-2 py-1.5 text-xs whitespace-normal min-w-0 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                                      disabled={
                                        !dueQuestions(
                                          directedTopics.get(topic.id) || []
                                        ).length ||
                                        dirty || remoteBusy || syncPending
                                      }
                                      onClick={() => onReview(
                                        dueQuestions(
                                          directedTopics.get(topic.id) || []
                                        )
                                      )}
                                    >
                                      Revisar
                                    </DSButton>

                                    <DSButton
                                      type="button"
                                      className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-2 py-1.5 text-xs whitespace-normal min-w-0 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                                      disabled={
                                        !(directedLaws.get(topic.id) || []).length
                                      }
                                      onClick={() => setLawTopic(
                                        lawTopic === topic.id ? null : topic.id
                                      )}
                                    >
                                      Lei Seca
                                      {' '}({(directedLaws.get(topic.id) || []).length})
                                    </DSButton>
                                  </div>

                                  {lawTopic === topic.id && (
                                    <div className="border-l border-sky-400/30 pl-3 space-y-3">
                                      <p className="text-xs text-sky-200/70">
                                        Sugestões por classificação coincidente.
                                        Confira a legislação e sua versão.
                                      </p>

                                      <DSButton type="button" onClick={()=>onLaw((directedLaws.get(topic.id)||[]).map(article=>String(article.id)))}>Abrir na biblioteca de Lei Seca</DSButton>
                                      {(directedLaws.get(topic.id) || []).map(article => (
                                        <details key={article.id}>
                                          <summary className="cursor-pointer text-xs">
                                            {fieldText(article, ['titulo_lei', 'title'])}
                                            {' · '}
                                            {fieldText(article, ['artigo', 'article', 'numero'])}
                                            {' · '}
                                            {fieldText(article, ['law_version', 'version']) || 'Versão não informada'}
                                          </summary>

                                          <p className="whitespace-pre-wrap text-sm py-2">
                                            {fieldText(article, ['texto', 'text', 'content', 'full_text']) || 'Consulte o texto na biblioteca de Lei Seca.'}
                                          </p>
                                        </details>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}

                              {stage === 'tracking' && (
                                <div className="grid min-w-0 grid-cols-2 sm:grid-cols-4 gap-2 mt-3 pt-2 border-t border-sky-400/10">
                                  {activities.map(activity => (
                                    <label
                                      key={activity.key}
                                      className="flex min-w-0 items-center gap-2 rounded-md border border-sky-400/10 px-2 py-2 text-xs text-sky-200/75"
                                    >
                                      <DSInput
                                        type="checkbox"
                                        className="accent-sky-500"
                                        checked={Boolean(
                                          topic.activities?.[activity.key]
                                        )}
                                        onChange={() =>
                                          markActivity(topic, activity.key)
                                        }
                                      />
                                      {activity.label}
                                    </label>
                                  ))}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      ))}

                      {stage === 'preview' && (
                        <div className="px-3 py-2">
                          <DSButton
                            type="button"
                            className="text-xs text-sky-300"
                            onClick={() => addTopic(subject)}
                          >
                            + Adicionar tópico
                          </DSButton>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {!total && (
              <p className="text-sm text-sky-200/70">
                Nenhum conteúdo verticalizado.
              </p>
            )}

            {stage === 'preview' && (
              <div className="flex flex-wrap gap-2">
                <DSButton
                  type="button"
                  className="ds-control-action rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                  onClick={() => addTopic()}
                >
                  + Nova matéria ou tópico
                </DSButton>

                <DSButton
                  type="button"
                  className="ds-primary"
                  onClick={() => {
              if (!edict.topics.length) {
                setError(
                  'Gere os topicos antes de confirmar o edital.'
                );
                return;
              }
                    if (!total) {
                      setError('Adicione pelo menos um tópico.');
                      return;
                    }

                    if (unclassified || duplicateCount) {
                      setError(
                        'Revise as matérias não classificadas e possíveis duplicidades.'
                      );
                      return;
                    }

                    if (save()) {
                      setStage('tracking');
                      setEditing(null);
                    }
                  }}
                >
                  Confirmar edital
                </DSButton>
              </div>
            )}
          </fieldset>
        </DS9SectionBox>
      )}
    </div>
  );
}
