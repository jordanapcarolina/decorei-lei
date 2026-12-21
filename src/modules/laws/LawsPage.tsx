
import { Button as DSButton, Input as DSInput, Select as DSSelect } from "../../components/ui/designSystem";
import { SectionTitle } from '../../components/ui/designSystem';
import { LawReadingButton } from './LawReadingButton';
import { LegislativeHierarchyTree } from './LegislativeHierarchyTree';
import { sortLawArticles } from '../../services/lawOrderingService';

// LAW_ARTICLE_ORDER_UI_V1

import { LawTopicBrowser } from './LawTopicBrowser';
import { useMemo, useState } from 'react';
import type { LawArticleItem, Question } from '../../types';

interface LawsPageProps {
edictArticleIds?: string[];
onClearEdictArticles?: ()=>void;
lawArticles: LawArticleItem[];
questions?: Question[];
onArticlesAdded?: (created: LawArticleItem[]) => void;
onTrainArticle?: (article: LawArticleItem, matchingQuestions: Question[]) => void;
}

const CHARS_PER_PAGE = 1800;

function getKey(art: LawArticleItem, i: number): string {
return String(art.id || `${art.materia}-${art.titulo_lei}-${art.numero_artigo}-${i}`);
}

function getBody(art: LawArticleItem): string {
const rec = art as unknown as Record<string, unknown>;
const list = [art.texto_artigo, rec.texto, rec.conteudo, rec.content, rec.full_text, rec.text];
for (const v of list) if (typeof v === 'string' && v.trim()) return v;
return '';
}

function formatReadableText(raw: string): string {
return raw
.replace(/\r\n/g, '\n')
.replace(/\s+\|\s+/g, '  |  ')
.replace(/\s+(BLOCO\s+[IVX]+\s*[–-])/g, '\n\n$1')
.replace(/\s+(Art\.\s*\d+|Arts\.\s*\d+)/g, '\n• $1')
.replace(/\n{3,}/g, '\n\n')
.trim();
}

function paginateFullText(fullText: string): string[] {
const formatted = formatReadableText(fullText);
if (!formatted) return ['Sem texto extraído neste registro.'];

const explicitPages = formatted
.split(/\n\s*-{2,}\s*P[áa]gina\s*\d+\s*-{2,}\s*\n/i)
.map((p) => p.trim())
.filter(Boolean);
if (explicitPages.length > 1) return explicitPages;

if (formatted.length <= CHARS_PER_PAGE) return [formatted];

const pages: string[] = [];
let cursor = 0;
while (cursor < formatted.length) {
let end = Math.min(cursor + CHARS_PER_PAGE, formatted.length);
if (end < formatted.length) {
  const breakPara = formatted.lastIndexOf('\n\n', end);
  const breakLine = formatted.lastIndexOf('\n', end);
  const breakSpace = formatted.lastIndexOf(' ', end);
  const bestCut = Math.max(breakPara, breakLine, breakSpace);
  if (bestCut > cursor + Math.floor(CHARS_PER_PAGE * 0.55)) {
    end = bestCut;
  }
}
pages.push(formatted.slice(cursor, end).trim());
cursor = end;
}
return pages.filter(Boolean);
}

function sanitizePdfAscii(input: string): string {
return input
.normalize('NFD')
.replace(/[\u0300-\u036f]/g, '')
.replace(/[^\x20-\x7E\n\r]/g, ' ')
.replace(/\\/g, '\\')
.replace(/\(/g, '\\(')
.replace(/\)/g, '\\)');
}

function wrapPdfText(text: string, maxChars = 88): string[] {
const lines: string[] = [];
for (const rawLine of sanitizePdfAscii(text).split(/\r?\n/)) {
if (!rawLine.trim()) {
  lines.push('');
  continue;
}
const words = rawLine.split(/\s+/);
let current = '';
for (const w of words) {
  const next = current ? `${current} ${w}` : w;
  if (next.length > maxChars) {
    if (current) lines.push(current);
    current = w.slice(0, maxChars);
  } else {
    current = next;
  }
}
if (current) lines.push(current);
}
return lines;
}

function buildPdfDownloadBlob(title: string, body: string): Blob {
const allLines = [...wrapPdfText(title, 76), '', ...wrapPdfText(body || 'Sem texto.', 88)];
const perPage = 46;
const pages: string[][] = [];
for (let i = 0; i < allLines.length; i += perPage) {
pages.push(allLines.slice(i, i + perPage));
}
if (!pages.length) pages.push(['Documento']);

const objects: string[] = [];
const pageIds: number[] = [];
let nextObjId = 4;

for (const pageLines of pages) {
const streamId = nextObjId++;
const pageId = nextObjId++;
pageIds.push(pageId);
const cmds = ['BT', '/F1 11 Tf', '50 760 Td', '15 TL'];
pageLines.forEach((ln, idx) => {
  cmds.push(idx === 0 ? `(${ln}) Tj` : `T* (${ln}) Tj`);
});
cmds.push('ET');
const streamBody = cmds.join('\n');
objects[streamId] = `${streamId} 0 obj\n<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream\nendobj`;
objects[pageId] = `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${streamId} 0 R >>\nendobj`;
}

objects[1] = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj';
objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>\nendobj`;
objects[3] = '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj';

let pdf = '%PDF-1.4\n';
const offsets: number[] = [0];
for (let id = 1; id < nextObjId; id += 1) {
offsets[id] = pdf.length;
pdf += `${objects[id]}\n`;
}
const xrefPos = pdf.length;
pdf += `xref\n0 ${nextObjId}\n0000000000 65535 f \n`;
for (let id = 1; id < nextObjId; id += 1) {
pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
}
pdf += `trailer\n<< /Size ${nextObjId} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
return new Blob([pdf], { type: 'application/pdf' });
}

function downloadPdfDirect(art: LawArticleItem) {
const title = `${art.materia || 'Materia'} - ${art.titulo_lei || 'Documento'}${art.numero_artigo ? ' (' + art.numero_artigo + ')' : ''}`;
const body = formatReadableText(getBody(art)) || 'Sem texto cadastrado.';
const blob = buildPdfDownloadBlob(title, body);
const url = URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = url;
a.download = `${art.titulo_lei || 'documento'}-${art.numero_artigo || 'conteudo'}.pdf`.replace(/[^a-zA-Z0-9._-]/g, '_');
document.body.appendChild(a);
a.click();
a.remove();
setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function OriginalLawsPage({ lawArticles, questions = [], onTrainArticle, edictArticleIds, onClearEdictArticles }: LawsPageProps) {
const [searchTerm, setSearchTerm] = useState('');
const [selectedMateria, setSelectedMateria] = useState('TODAS');
const [deletedIds, setDeletedIds] = useState<string[]>([]);
const [deletedKeys, setDeletedKeys] = useState<string[]>([]);
const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
const [expanded, setExpanded] = useState<Record<string, boolean>>({});
const [pageByItem, setPageByItem] = useState<Record<string, number>>({});

const allItems = useMemo(() => {
return lawArticles.filter((item, i) => {
  const idStr = String(item.id || '').trim();
  const k = getKey(item, i);
  if (idStr && deletedIds.includes(idStr)) return false;
  if (deletedKeys.includes(k)) return false;
  return true;
});
}, [lawArticles, deletedIds, deletedKeys]);

const materias = useMemo(() => {
const s = new Set<string>();
allItems.forEach((a) => a.materia && s.add(a.materia));
return ['TODAS', ...Array.from(s).sort((a, b) => a.localeCompare(b, 'pt-BR'))];
}, [allItems]);

const filtered = useMemo(() => {
const q = searchTerm.trim().toLowerCase();
return sortLawArticles(allItems.filter((item) => {
  if (edictArticleIds && !edictArticleIds.includes(String(item.id))) return false;
  if (selectedMateria !== 'TODAS' && item.materia !== selectedMateria) return false;
  if (!q) return true;
  return (
    (item.titulo_lei || '').toLowerCase().includes(q) ||
    (item.numero_artigo || '').toLowerCase().includes(q) ||
    getBody(item).toLowerCase().includes(q)
  );
}));
}, [allItems, searchTerm, selectedMateria, edictArticleIds]);

const handleDeleteAll = () => {
if (!confirmDeleteAll) {
  setConfirmDeleteAll(true);
  return;
}
const ids = filtered.map((item) => String(item.id || '').trim()).filter(Boolean);
const keys = filtered.map((item, i) => getKey(item, i));
if (ids.length > 0) setDeletedIds((prev) => Array.from(new Set([...prev, ...ids])));
if (keys.length > 0) setDeletedKeys((prev) => Array.from(new Set([...prev, ...keys])));
setConfirmDeleteAll(false);
};

const setItemPage = (key: string, nextPage: number, totalPages: number) => {
const clamped = Math.max(0, Math.min(totalPages - 1, nextPage));
setPageByItem((prev) => ({ ...prev, [key]: clamped }));
};

return (
<div className="space-y-4">
  <section className="bg-[#0b1833]/80 rounded-xl border border-sky-400/20 p-6 space-y-4">
    <SectionTitle className="text-lg font-bold text-white">Leis</SectionTitle>
    {edictArticleIds && <div className="flex flex-wrap gap-2 items-center"><span className="text-xs">Artigos sugeridos pelo edital. Confira a classificação e versão.</span><DSButton type="button" onClick={onClearEdictArticles}>Mostrar biblioteca completa</DSButton></div>}
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <DSInput
        type="text"
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
        placeholder="Buscar..."
        className="sm:col-span-2 border border-sky-400/20 rounded-lg px-3 py-2 text-sm bg-[#0b1833]/80"
      />
      <DSSelect
        value={selectedMateria}
        onChange={(e) => setSelectedMateria(e.target.value)}
        className="border border-sky-400/20 rounded-lg px-3 py-2 text-sm bg-[#0b1833]/80"
      >
        {materias.map((m) => (
          <option key={m} value={m}>
            {m === 'TODAS' ? 'Todas as matérias' : m}
          </option>
        ))}
      </DSSelect>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="text-xs font-semibold text-sky-100/85">
        Leis Cadastradas ({filtered.length})
      </div>
      {filtered.length > 0 && (
        <div className="flex items-center gap-2">
          <DSButton
            type="button"
            onClick={handleDeleteAll}
            className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
          >
            {confirmDeleteAll ? `Confirmar excluir todos (${filtered.length})` : 'Excluir todos'}
          </DSButton>
          {confirmDeleteAll && (
            <DSButton
              type="button"
              onClick={() => setConfirmDeleteAll(false)}
              className="px-2.5 py-1.5 rounded-lg bg-sky-950/65 hover:bg-sky-900/60 text-sky-50 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </DSButton>
          )}
        </div>
      )}
    </div>
  </section>

  <section className="space-y-2.5">
    {filtered.map((art, idx) => {
      const k = getKey(art, idx);
      const open = Boolean(expanded[k]);
      const body = getBody(art);
      const pages = open ? paginateFullText(body) : [];
      const activePage = Math.min(pageByItem[k] ?? 0, Math.max(0, pages.length - 1));
      return (
        <article key={k} className="bg-[#0b1833]/80 rounded-xl border border-sky-400/20 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-sky-100/85">
              <span className="font-bold text-white">{art.materia}</span> •{' '}
              <span className="font-semibold text-white">{art.titulo_lei}</span>
              {art.numero_artigo ? ` — ${art.numero_artigo}` : ''}
              {art.law_version && (
                <span className="ml-2 text-slate-400">
                  {art.law_version}
                </span>
              )}
              {/* LAW_HIERARCHY_UI_V1 */}
              {Array.isArray(art.legislative_hierarchy) &&
                art.legislative_hierarchy.length > 0 && (
                <div className="mt-2 space-y-1">
                  {art.legislative_hierarchy.map((heading, index) => (
                    <div
                      key={`${heading.level}-${heading.label}-${index}`}
                      className="text-xs text-sky-200/80"
                      style={{ paddingLeft: Math.min(index, 5) * 12 }}
                    >
                      <span className="font-semibold">
                        {heading.level} {heading.label}
                      </span>
                      {heading.title && (
                        <span> - {heading.title}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {art.is_revoked && (
                <span className="ml-2 rounded bg-slate-700 px-2 py-1 text-xs text-slate-200">
                  Revogado
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <DSButton
                type="button"
                onClick={() => setExpanded((p) => ({ ...p, [k]: !p[k] }))}
                className="px-2.5 py-1 rounded-lg bg-sky-950/65 hover:bg-sky-900/60 text-white text-xs font-semibold cursor-pointer"
              >
                {open ? 'Ocultar' : 'Exibir'}
              </DSButton>
              <DSButton
                type="button"
                onClick={() => downloadPdfDirect(art)}
                className="px-2.5 py-1 rounded-lg border border-sky-400/20 hover:bg-[#081226]/70 text-white text-xs font-semibold cursor-pointer"
              >
                Baixar
              </DSButton>
              <DSButton
                type="button"
                onClick={() => {
                  const idStr = String(art.id || '').trim();
                  if (idStr) setDeletedIds((prev) => Array.from(new Set([...prev, idStr])));
                  setDeletedKeys((prev) => Array.from(new Set([...prev, k])));
                }}
                className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Excluir
              </DSButton>
              {onTrainArticle && !art.is_revoked && (
                <DSButton
                  type="button"
                  onClick={() => onTrainArticle(art, questions)}
                  className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer"
                >
                  Treinar →
                </DSButton>
              )}
            </div>
          </div>
          {open && (
            <div className="pt-3 border-t border-sky-400/20 space-y-3">
              {pages.length > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#081226]/70 border border-sky-400/20 rounded-lg px-3 py-2 text-xs">
                  <DSButton
                    type="button"
                    disabled={activePage === 0}
                    onClick={() => setItemPage(k, activePage - 1, pages.length)}
                    className="px-2.5 py-1 rounded bg-[#0b1833]/80 border border-sky-400/20 font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    ← Página anterior
                  </DSButton>
                  <span className="font-semibold text-sky-50">
                    Página {activePage + 1} de {pages.length}
                  </span>
                  <DSButton
                    type="button"
                    disabled={activePage >= pages.length - 1}
                    onClick={() => setItemPage(k, activePage + 1, pages.length)}
                    className="px-2.5 py-1 rounded bg-[#0b1833]/80 border border-sky-400/20 font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Próxima página →
                  </DSButton>
                </div>
              )}
              <div className="bg-[#081226]/70 border border-sky-400/20 rounded-lg p-4 text-sm text-white leading-7 whitespace-pre-line">
                {pages[activePage]}
              </div>

              {activePage === pages.length - 1 &&
                body.trim() && (
                  <LawReadingButton
                    articleId={String(art.id || '')}
                    revoked={art.is_revoked}
                  />
              )}
            </div>
          )}
        </article>
      );
    })}
  </section>
</div>
);
}


// LAW_TOPIC_NAVIGATION_V1

export function LawsPage(props: LawsPageProps) {

  const [mode, setMode] = useState<
    'theme' | 'subtheme' | 'article' | 'legislation'
  >('article');

  const tabs = [
    { id: 'theme', label: 'Tema' },
    { id: 'subtheme', label: 'Subtema' },
    { id: 'article', label: 'Artigo' },
    { id: 'legislation', label: 'Legislação' }
  ] as const;

  return (
    <div className="space-y-5">

      <nav
        aria-label="Navegação da legislação" className="ds-control-tabs"
      >

        {tabs.map(tab => (

          <DSButton
            key={tab.id}
            type="button"
            aria-pressed={mode === tab.id}
            onClick={() => setMode(tab.id)} className="ds-control-tab"
          >
            {tab.label}
          </DSButton>

        ))}

      </nav>

      {mode === 'legislation' && (
        <LegislativeHierarchyTree articles={props.lawArticles} />
      )}

      <div hidden={mode !== 'article'}>
        <OriginalLawsPage {...props} />
      </div>

      {(mode === 'theme' || mode === 'subtheme') && (
        <LawTopicBrowser
          articles={props.lawArticles}
          mode={mode}
        />
      )}

    </div>
  );
}