import { StatusIndicator as DS11StatusIndicator } from "../../components/ui/designSystem";
import { MetricBox as DS9MetricBox } from "../../components/ui/designSystem";
import { Button as DSButton, Input as DSInput, Select as DSSelect } from "../../components/ui/designSystem";
import { SectionTitle } from '../../components/ui/designSystem';
import { uiConfirm } from '../../components/ui/dialogs';
import { useMemo, useState } from 'react';
import type { LawArticleItem, Question } from '../../types';
import { getLawPdfUrl } from '../../services/lawPdfService';

interface Props {
  laws: LawArticleItem[];
  questions: Question[];
  onDelete: (law: LawArticleItem, key: string) => Promise<void>;
}

interface LawGroup {
  key: string;
  subject: string;
  title: string;
  version: string;
  articles: LawArticleItem[];
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function isVerified(law: LawArticleItem): boolean {
  return Boolean(
    law.is_verified === true &&
    law.verified_at &&
    law.official_source?.trim() &&
    law.texto_artigo?.trim()
  );
}

function formatVersion(version: string): string {
  const [kind, date] = version.split(':');

  const labels: Record<string, string> = {
    original: 'Redação original',
    atualizada: 'Redação atualizada',
    edital: 'Versão específica do edital',
  };

  const label = labels[kind] ?? kind;

  return date
    ? `${label} — ${date.split('-').reverse().join('/')}`
    : label;
}

// LAW_LIBRARY_V1
export function LawLibraryPanel({
  laws,
  questions,
  onDelete,
}: Props) {

  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [reading, setReading] = useState<Record<string, boolean>>({});
  const [pdfLoading, setPdfLoading] = useState('');
  const [pdfError, setPdfError] = useState('');
  const [pdfUrl, setPdfUrl] = useState('');
  const [deleting, setDeleting] = useState('');

  const questionLinks = useMemo(() => {

    const map = new Map<string, Set<string>>();

    for (const question of questions) {
      const devices =
        question.payload?.legalClassification?.devices ?? [];

      for (const device of devices) {
        if (!device.lawArticleId) continue;

        const id = String(device.lawArticleId);

        if (!map.has(id)) {
          map.set(id, new Set());
        }

        map.get(id)!.add(String(question.id));
      }
    }

    return map;

  }, [questions]);

  const subjects = useMemo(
    () => Array.from(new Set(
      laws.map(law => law.materia || 'Geral')
    )).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [laws]
  );

  const groups = useMemo(() => {

    const result = new Map<string, LawGroup>();

    for (const law of laws) {

      const subjectName = law.materia || 'Geral';
      const title = law.titulo_lei || 'Norma não identificada';
      const version = law.law_version || 'Versão não definida';

      if (subject && subjectName !== subject) continue;

      const searchable = normalize([
        subjectName,
        title,
        law.numero_artigo,
        law.tema,
        law.subtema,
        version,
      ].filter(Boolean).join(' '));

      if (search.trim() && !searchable.includes(normalize(search))) {
        continue;
      }

      const key = JSON.stringify([
        subjectName,
        law.law_identifier || title,
        version,
      ]);

      if (!result.has(key)) {
        result.set(key, {
          key,
          subject: subjectName,
          title,
          version,
          articles: [],
        });
      }

      result.get(key)!.articles.push(law);
    }

    return Array.from(result.values())
      .map(group => ({
        ...group,
        articles: group.articles.sort((a, b) =>
          a.numero_artigo.localeCompare(
            b.numero_artigo,
            'pt-BR',
            { numeric: true }
          )
        ),
      }))
      .sort((a, b) =>
        a.subject.localeCompare(b.subject, 'pt-BR') ||
        a.title.localeCompare(b.title, 'pt-BR') ||
        a.version.localeCompare(b.version, 'pt-BR')
      );

  }, [laws, search, subject]);

  async function openPdf(path: string) {

    setPdfLoading(path);
    setPdfError('');
    setPdfUrl('');

    try {
      const url = await getLawPdfUrl(path);
      setPdfUrl(url);

    } catch (error) {
      setPdfError(
        error instanceof Error
          ? error.message
          : 'Não foi possível recuperar o PDF.'
      );

    } finally {
      setPdfLoading('');
    }
  }

  async function deleteArticle(law: LawArticleItem) {

    const id = String(law.id);

    if (questionLinks.get(id)?.size) {
      return;
    }

    if (!await uiConfirm(
      `Excluir ${law.numero_artigo} de ${law.titulo_lei}?`
    )) {
      return;
    }

    setDeleting(id);

    try {
      await onDelete(law, id);
    } finally {
      setDeleting('');
    }
  }

  return (
    <section className="ds-page space-y-5 text-slate-100">

      <header className="space-y-2">
        <SectionTitle className="font-bold text-sky-300">
          Biblioteca legislativa
        </SectionTitle>

        <p className="text-slate-300">
          Consulte os artigos cadastrados e suas vinculações.
        </p>
      </header>

      <div className="ds-metrics">

        <DS9MetricBox className="ds-metric">
          <p className="text-sm text-slate-300">
            Artigos cadastrados
          </p>
          <div className="ds-metric-value text-sky-300">
            {laws.length}
          </div>
        </DS9MetricBox>

        <DS9MetricBox className="ds-metric">
          <p className="text-sm text-slate-300">
            Artigos conferidos
          </p>
          <div className="ds-metric-value text-emerald-300">
            {laws.filter(isVerified).length}
          </div>
        </DS9MetricBox>

      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">

        <DSInput
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="Pesquisar legislação, artigo ou tema..."
          aria-label="Pesquisar legislação"
          className="w-full rounded-xl border border-sky-400/30 bg-[#071329] p-3 text-white"
        />

        <DSSelect
          value={subject}
          onChange={event => setSubject(event.target.value)}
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

      </div>

      {pdfError && (
        <p role="alert" className="text-rose-300">
          {pdfError}
        </p>
      )}

      {pdfUrl && (
        <div className="rounded-xl border border-sky-400/30 bg-[#131c31] p-4 space-y-3">
          <p>PDF original disponível temporariamente.</p>

          <a
            href={pdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex ds-control-action bg-sky-700 text-white"
          >
            Abrir PDF original
          </a>

          <DSButton
            type="button"
            onClick={() => setPdfUrl('')}
            className="ml-3 px-4 py-2 text-slate-300"
          >
            Fechar
          </DSButton>
        </div>
      )}

      {groups.length === 0 && (
        <div className="rounded-2xl border border-sky-400/20 bg-[#131c31] p-5 text-slate-300">
          Nenhum artigo encontrado.
        </div>
      )}

      {groups.map((group, index) => {

        const linkedQuestions = new Set<string>();

        for (const law of group.articles) {
          for (const id of questionLinks.get(String(law.id)) ?? []) {
            linkedQuestions.add(id);
          }
        }

        const verifiedCount =
          group.articles.filter(isVerified).length;

        const showSubject =
          index === 0 ||
          groups[index - 1].subject !== group.subject;

        return (
          <div key={group.key} className="space-y-3">

            {showSubject && (
              <h3 className="font-semibold text-sky-300">
                {group.subject}
              </h3>
            )}

            <div className="rounded-2xl border border-sky-400/20 bg-[#131c31] p-5 space-y-4">

              <h3 className="font-bold text-sky-100">
                {group.title}
              </h3>

              <p className="text-sm text-sky-300">
                {formatVersion(group.version)}
              </p>

              <div className="grid grid-cols-2 gap-4">

                <div>
                  <div className="text-3xl font-bold text-white">
                    {group.articles.length}
                  </div>
                  <p className="text-sm text-slate-300">
                    Artigos exibidos
                  </p>
                </div>

                <div>
                  <div className="text-3xl font-bold text-white">
                    {linkedQuestions.size}
                  </div>
                  <p className="text-sm text-slate-300">
                    Questões vinculadas
                  </p>
                </div>

              </div>

              <p className={
                verifiedCount === group.articles.length
                  ? 'text-emerald-300'
                  : 'text-amber-300'
              }>
                {verifiedCount} de {group.articles.length} artigos conferidos
              </p>

              <DSButton
                type="button"
                aria-expanded={Boolean(expanded[group.key])}
                onClick={() => setExpanded(previous => ({
                  ...previous,
                  [group.key]: !previous[group.key],
                }))}
                className="ds-primary w-full"
              >
                {expanded[group.key]
                  ? 'Recolher artigos'
                  : 'Visualizar artigos'}
              </DSButton>

              {expanded[group.key] && (
                <div className="space-y-3">

                  {group.articles.map(law => {

                    const id = String(law.id);
                    const count = questionLinks.get(id)?.size ?? 0;

                    return (
                      <article
                        key={id}
                        className="rounded-xl border border-sky-400/20 bg-[#071329] p-4 space-y-3"
                      >

                        <div className="flex flex-wrap items-center justify-between gap-2">

                          <h4 className="font-bold text-sky-100">
                            {law.numero_artigo}
                          </h4>

                          <DS11StatusIndicator className={
                            isVerified(law)
                              ? 'text-sm text-emerald-300'
                              : 'text-sm text-amber-300'
                          }>
                            {isVerified(law)
                              ? 'Conferido'
                              : 'Não conferido'}
                          </DS11StatusIndicator>

                        </div>

                        {(law.tema || law.subtema) && (
                          <p className="text-slate-300">
                            {[law.tema, law.subtema]
                              .filter(Boolean).join(' • ')}
                          </p>
                        )}

                        <p className="text-sm text-sky-300">
                          {count} questões vinculadas
                        </p>

                        <div className="flex flex-wrap gap-2">

                          <DSButton
                            type="button"
                            aria-expanded={Boolean(reading[id])}
                            onClick={() => setReading(previous => ({
                              ...previous,
                              [id]: !previous[id],
                            }))}
                            className="ds-control-action bg-sky-900 text-white"
                          >
                            {reading[id]
                              ? 'Recolher texto'
                              : 'Ler artigo'}
                          </DSButton>

                          {law.arquivo_pdf_path && (
                            <DSButton
                              type="button"
                              disabled={Boolean(pdfLoading)}
                              onClick={() => void openPdf(law.arquivo_pdf_path!)}
                              className="ds-control-action border border-sky-400/30 text-sky-200"
                            >
                              {pdfLoading === law.arquivo_pdf_path
                                ? 'Carregando...'
                                : 'PDF original'}
                            </DSButton>
                          )}

                          <DSButton
                            type="button"
                            disabled={count > 0 || Boolean(deleting)}
                            onClick={() => void deleteArticle(law)}
                            className="ds-control-action ds-control-danger disabled:opacity-40"
                          >
                            {deleting === id
                              ? 'Excluindo...'
                              : count > 0
                                ? 'Exclusão bloqueada'
                                : 'Excluir'}
                          </DSButton>

                        </div>

                        {reading[id] && (
                          <div className="space-y-4 border-t border-sky-400/20 pt-4">

                            <div className="lex-reading whitespace-pre-wrap text-slate-100">
                              {law.texto_artigo}
                            </div>

                            {law.official_source && (
                              <p className="text-sm text-slate-400 break-all">
                                Fonte: {law.official_source}
                              </p>
                            )}

                          </div>
                        )}

                      </article>
                    );
                  })}

                </div>
              )}

            </div>
          </div>
        );
      })}

      <p className="text-sm text-slate-400">
        As vinculações consideram as questões atualmente
        carregadas no aplicativo.
      </p>

    </section>
  );
}