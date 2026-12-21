import { MetricValue as DS11MetricValue } from "../../components/ui/designSystem";
import { SectionBox as DS9SectionBox } from "../../components/ui/designSystem";
import { Button as DSButton, Input as DSInput, Select as DSSelect } from "../../components/ui/designSystem";
import { SectionTitle } from '../../components/ui/designSystem';
import { useMemo, useState } from 'react';
import type { Question, LawArticleItem } from '../../types';
import {
  applyLawPreferences,
  type LawPreference,
} from '../../services/lawPreferencesService';
import { findLegalArticle } from '../../utils/legalLinking';

interface Props {
  questions: Question[];
  laws: LawArticleItem[];
  preferences: LawPreference[];
}

type LinkStatus =
  | 'linked'
  | 'ready'
  | 'classification'
  | 'version'
  | 'article'
  | 'analysis'
  | 'answer';

const STATUS_LABELS: Record<LinkStatus, string> = {
  linked: 'Texto legal vinculado',
  ready: 'Disponível para vinculação',
  classification: 'Classificação jurídica pendente',
  version: 'Sem versão legislativa válida',
  article: 'Artigo indisponível ou não conferido',
  analysis: 'Análise jurídica pendente',
  answer: 'Gabarito pendente de confirmação',
};

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function inspectQuestion(
  question: Question,
  laws: LawArticleItem[],
  preferences: LawPreference[]
): LinkStatus {

  const payload = question.payload;
  const analysis = payload?.lexAnalysis;
  const classification = payload?.legalClassification;

  if (
    !payload ||
    payload.answerConfirmed !== true ||
    typeof payload.correctIndex !== 'number' ||
    !Number.isInteger(payload.correctIndex) ||
    payload.correctIndex < 0 ||
    payload.correctIndex >= (payload.options?.length ?? 0)
  ) {
    return 'answer';
  }

  if (
    !classification ||
    !['identified', 'verified'].includes(classification.status) ||
    !Array.isArray(classification.devices) ||
    classification.devices.filter(
      device => device.role === 'primary'
    ).length !== 1
  ) {
    return 'classification';
  }

  if (
    analysis?.status !== 'ready' ||
    analysis.correctLetter !==
      String.fromCharCode(65 + payload.correctIndex)
  ) {
    return 'analysis';
  }

  const primary = classification.devices.find(
    device => device.role === 'primary'
  )!;

  const existing = findLegalArticle(primary, laws);

  if (
    analysis.lawVerified === true &&
    primary.verified === true &&
    existing &&
    String(existing.id) === String(primary.lawArticleId) &&
    analysis.articleText === existing.texto_artigo &&
    analysis.lawVersion === existing.law_version
  ) {
    return 'linked';
  }

  const prepared = applyLawPreferences(
    payload,
    preferences,
    laws
  );

  const device = prepared.legalClassification?.devices.find(
    item => item.role === 'primary'
  );

  if (!device?.lawVersion) {
    return 'version';
  }

  if (!findLegalArticle(device, laws)) {
    return 'article';
  }

  return 'ready';
}

// LEGAL_LINKS_PANEL_V1
export function LegalLinksPanel({
  questions,
  laws,
  preferences,
}: Props) {

  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [status, setStatus] = useState('all');
  const [expanded, setExpanded] =
    useState<Record<string, boolean>>({});

  const [limit, setLimit] = useState(30);

  const rows = useMemo(() =>
    questions.map(question => {

      const primary =
        question.payload?.legalClassification?.devices?.find(
          device => device.role === 'primary'
        );

      return {
        question,
        subject: question.subject || 'Geral',
        legislation:
          primary?.legislation ||
          question.legislation ||
          'Não identificada',
        article:
          primary?.article ||
          question.article ||
          'Não identificado',
        status: inspectQuestion(
          question,
          laws,
          preferences
        ),
      };

    }),
    [questions, laws, preferences]
  );

  const counts = useMemo(() => {

    const result: Record<LinkStatus, number> = {
      linked: 0,
      ready: 0,
      classification: 0,
      version: 0,
      article: 0,
      analysis: 0,
      answer: 0,
    };

    for (const row of rows) {
      result[row.status]++;
    }

    return result;

  }, [rows]);

  const subjects = Array.from(new Set(
    rows.map(row => row.subject)
  )).sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const filtered = rows.filter(row => {

    if (subject && row.subject !== subject) {
      return false;
    }

    if (status === 'pending' && row.status === 'linked') {
      return false;
    }

    if (
      status !== 'all' &&
      status !== 'pending' &&
      row.status !== status
    ) {
      return false;
    }

    const text = normalize([
      row.subject,
      row.legislation,
      row.article,
      row.question.topic,
      row.question.full_text,
      row.question.banca,
    ].filter(Boolean).join(' '));

    return text.includes(normalize(search));
  });

  const metrics = [
    {
      label: 'Questões vinculadas',
      value: counts.linked,
      color: 'text-emerald-300',
      filter: 'linked',
    },
    {
      label: 'Questões pendentes',
      value: rows.length - counts.linked,
      color: 'text-amber-300',
      filter: 'pending',
    },
    {
      label: 'Disponíveis para vinculação',
      value: counts.ready,
      color: 'text-sky-300',
      filter: 'ready',
    },
    {
      label: 'Sem classificação jurídica',
      value: counts.classification,
      color: 'text-rose-300',
      filter: 'classification',
    },
    {
      label: 'Sem versão válida',
      value: counts.version,
      color: 'text-sky-200',
      filter: 'version',
    },
    {
      label: 'Artigo indisponível',
      value: counts.article,
      color: 'text-amber-300',
      filter: 'article',
    },
    {
      label: 'Análise pendente',
      value: counts.analysis,
      color: 'text-amber-300',
      filter: 'analysis',
    },
    {
      label: 'Gabarito pendente',
      value: counts.answer,
      color: 'text-rose-300',
      filter: 'answer',
    },
  ];

  return (
    <DS9SectionBox className="ds-page ds-panel space-y-5 text-slate-100">

      <header className="space-y-2">
        <SectionTitle className="font-bold text-sky-300">
          Vinculações jurídicas
        </SectionTitle>
        <p className="text-slate-300">
          Acompanhe a associação das questões com
          a legislação cadastrada.
        </p>
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">

        {metrics.map(metric => (
          <DSButton
            key={metric.filter}
            type="button"
            aria-pressed={status === metric.filter}
            onClick={() => {
              setStatus(metric.filter);
              setLimit(30);
            }}
            className={`ds-metric text-left !rounded-2xl ${
              status === metric.filter
                ? 'ring-2 ring-sky-400'
                : ''
            }`}
          >
            <p className="text-sm text-slate-300">
              {metric.label}
            </p>

            <DS11MetricValue className={`ds-metric-value ${metric.color}`}>
              {metric.value}
            </DS11MetricValue>
          </DSButton>
        ))}

      </div>

      <div className="rounded-2xl border border-sky-400/20 bg-[#131c31] p-4 space-y-3">

        <h3 className="font-semibold text-sky-200">
          Filtros de vinculação
        </h3>

        <DSInput
          value={search}
          onChange={event => {
            setSearch(event.target.value);
            setLimit(30);
          }}
          placeholder="Pesquisar legislação, artigo ou questão..."
          aria-label="Pesquisar vinculações"
          className="w-full rounded-xl border border-sky-400/30 bg-[#071329] p-3 text-white"
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">

          <DSSelect
            value={subject}
            onChange={event => {
              setSubject(event.target.value);
              setLimit(30);
            }}
            aria-label="Filtrar matéria"
            className="w-full rounded-xl border border-sky-400/30 bg-[#071329] p-3 text-white"
          >
            <option value="">Todas as matérias</option>

            {subjects.map(item => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </DSSelect>

          <DSSelect
            value={status}
            onChange={event => {
              setStatus(event.target.value);
              setLimit(30);
            }}
            aria-label="Filtrar situação"
            className="w-full rounded-xl border border-sky-400/30 bg-[#071329] p-3 text-white"
          >
            <option value="all">Todas as situações</option>
            <option value="pending">Todas as pendências</option>

            {Object.entries(STATUS_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </DSSelect>

        </div>

        <DSButton
          type="button"
          onClick={() => {
            setSearch('');
            setSubject('');
            setStatus('all');
            setLimit(30);
          }}
          className="ds-control-action border border-sky-400/30 text-sky-200"
        >
          Limpar filtros
        </DSButton>

      </div>

      <p className="text-sm text-slate-300">
        {filtered.length} questões encontradas
      </p>

      {filtered.length === 0 && (
        <p className="rounded-xl bg-[#131c31] p-4">
          Nenhuma questão encontrada.
        </p>
      )}

      {filtered.slice(0, limit).map(row => {

        const id = String(row.question.id);

        return (
          <article
            key={id}
            className="rounded-2xl border border-sky-400/20 bg-[#131c31] p-4 space-y-3"
          >

            <p className="text-sm text-sky-300">
              {row.subject}
            </p>

            <h3 className="font-semibold text-slate-100">
              {row.legislation} — {row.article}
            </h3>

            <p className={
              row.status === 'linked'
                ? 'text-emerald-300'
                : row.status === 'ready'
                  ? 'text-sky-300'
                  : 'text-amber-300'
            }>
              {STATUS_LABELS[row.status]}
            </p>

            <DSButton
              type="button"
              aria-expanded={Boolean(expanded[id])}
              onClick={() => setExpanded(previous => ({
                ...previous,
                [id]: !previous[id],
              }))}
              className="ds-control-action border border-sky-400/30 text-sky-200"
            >
              {expanded[id]
                ? 'Recolher questão'
                : 'Visualizar questão'}
            </DSButton>

            {expanded[id] && (
              <div className="border-t border-sky-400/20 pt-4 space-y-3">

                <div className="lex-reading whitespace-pre-wrap">
                  {row.question.full_text || row.question.prompt}
                </div>

                {(row.question.payload?.options ?? []).map(
                  (option, index) => (
                    <p key={index} className="text-slate-200">
                      {String.fromCharCode(65 + index)}. {option}
                    </p>
                  )
                )}

                <p className="text-sm text-slate-300">
                  Banca: {row.question.banca || 'Não informada'}
                </p>

              </div>
            )}

          </article>
        );
      })}

      {filtered.length > limit && (
        <DSButton
          type="button"
          onClick={() => setLimit(previous => previous + 30)}
          className="ds-primary w-full"
        >
          Carregar mais questões
        </DSButton>
      )}

      <p className="text-sm text-slate-400">
        Os indicadores consideram as questões carregadas.
        Cada questão recebe uma situação principal.
        A vinculação do texto legal não equivale à
        validação integral da análise jurídica.
      </p>

    </DS9SectionBox>
  );
}