import { SectionTitle } from '../../components/ui/designSystem';
import { LawReadingButton } from './LawReadingButton';
import { useMemo } from 'react';
import type { LawArticleItem } from '../../types';
import { sortLawArticles } from '../../services/lawOrderingService';

type TreeNode = {
  label: string;
  children: Map<string, TreeNode>;
  articles: LawArticleItem[];
};

function makeNode(label: string): TreeNode {
  return {
    label,
    children: new Map(),
    articles: [],
  };
}

function childNode(
  parent: TreeNode,
  key: string,
  label: string
): TreeNode {
  let child = parent.children.get(key);
  if (!child) {
    child = makeNode(label);
    parent.children.set(key, child);
  }
  return child;
}

function countArticles(node: TreeNode): number {
  return node.articles.length +
    Array.from(node.children.values()).reduce(
      (total, child) => total + countArticles(child),
      0
    );
}

function Branch({
  node,
  depth = 0,
}: {
  node: TreeNode;
  depth?: number;
}) {
  return (
    <details
      open={depth === 0}
      className="border-l border-sky-400/20 pl-3 py-1"
    >
      <summary className="cursor-pointer text-sm font-medium text-sky-100 py-1">
        {node.label}
        <span className="ml-2 text-xs font-normal text-slate-400">
          ({countArticles(node)})
        </span>
      </summary>

      <div className="pl-2 space-y-1">
        {Array.from(node.children.entries()).map(([key, child]) => (
          <Branch key={key} node={child} depth={depth + 1} />
        ))}

        {node.articles.map((article, index) => (
          <details
            key={`${article.id ?? article.numero_artigo}-${index}`}
            className="py-1"
          >
            <summary className="cursor-pointer text-sm text-slate-200">
              {article.numero_artigo}
              {article.is_revoked && (
                <span className="ml-2 text-xs text-amber-300">
                  Revogado
                </span>
              )}
            </summary>

            <div className="mt-2 rounded-lg bg-[#081226] p-3 text-sm leading-7 whitespace-pre-wrap text-slate-100">
              {article.texto_artigo || 'Texto indisponível.'}
            </div>

            {article.texto_artigo?.trim() && (
              <LawReadingButton
                articleId={String(article.id || '')}
                revoked={article.is_revoked}
              />
            )}
          </details>
        ))}
      </div>
    </details>
  );
}

// LAW_SAVED_HIERARCHY_TREE_V1
export function LegislativeHierarchyTree({
  articles,
}: {
  articles: LawArticleItem[];
}) {
  const root = useMemo(() => {
    const result = makeNode('Legislação');

    for (const article of sortLawArticles(articles)) {
      let node = childNode(
        result,
        article.materia || 'Sem matéria',
        article.materia || 'Sem matéria'
      );

      const title = article.titulo_lei || 'Sem identificação';
      const version = article.law_version || '';

      node = childNode(
        node,
        JSON.stringify([
          article.law_identifier || '',
          title,
          version,
        ]),
        version ? `${title} — ${version}` : title
      );

      for (const heading of article.legislative_hierarchy ?? []) {
        const label = [
          heading.level,
          heading.label,
        ].filter(Boolean).join(' ');

        node = childNode(
          node,
          JSON.stringify([
            heading.level,
            heading.label,
            heading.title || '',
          ]),
          heading.title
            ? `${label} — ${heading.title}`
            : label
        );
      }

      node.articles.push(article);
    }

    return result;
  }, [articles]);

  return (
    <section className="rounded-xl border border-sky-400/20 bg-[#0f1626] p-4 space-y-3">
      <SectionTitle className="text-base font-bold text-sky-200">
        Organização hierárquica da legislação
      </SectionTitle>

      <p className="text-xs text-slate-400">
        Consulte a estrutura e a redação dos artigos cadastrados.
      </p>

      {articles.length === 0 ? (
        <p className="text-sm text-slate-400">
          Nenhuma legislação cadastrada.
        </p>
      ) : (
        Array.from(root.children.entries()).map(([key, node]) => (
          <Branch key={key} node={node} />
        ))
      )}
    </section>
  );
}