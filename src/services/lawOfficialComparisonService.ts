// LAW_OFFICIAL_COMPARISON_V1

export interface ComparableLawArticle {
  titulo_lei: string;
  numero_artigo: string;
  texto_artigo: string;
}

export type LawComparisonStatus =
  | 'compatible'
  | 'divergent'
  | 'inconclusive';

export type ArticleComparisonStatus =
  | 'identical'
  | 'formatting_only'
  | 'different'
  | 'missing'
  | 'extra';

export interface ArticleComparison {
  key: string;
  legislation: string;
  article: string;
  status: ArticleComparisonStatus;
  importedText?: string;
  officialText?: string;
}

export interface LawComparisonResult {
  status: LawComparisonStatus;
  comparedAt: string;
  importedCount: number;
  officialCount: number;
  identical: number;
  formattingOnly: number;
  different: number;
  missing: number;
  extra: number;
  duplicates: string[];
  issues: string[];
  articles: ArticleComparison[];
}

export function normalizeComparisonText(
  value: string
): string {
  return value
    .normalize('NFC')
    .replace(/\s+/gu, ' ')
    .trim();
}

function normalizeIdentity(value: string): string {
  return normalizeComparisonText(value)
    .toLocaleLowerCase('pt-BR');
}

function normalizeArticleNumber(value: string): string {
  return normalizeIdentity(value)
    .replace(/^(?:art\.|artigo)\s*/i, '')
    .replace(/[\u00ba\u00b0]/g, '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, '')
    .replace(/\.$/, '');
}

function articleKey(article: ComparableLawArticle): string {
  return JSON.stringify([
    normalizeIdentity(article.titulo_lei),
    normalizeArticleNumber(article.numero_artigo)
  ]);
}

export function compareLawArticles(
  imported: readonly ComparableLawArticle[],
  official: readonly ComparableLawArticle[]
): LawComparisonResult {

  const issues: string[] = [];
  const duplicates: string[] = [];
  const articles: ArticleComparison[] = [];

  function index(
    list: readonly ComparableLawArticle[],
    origin: string
  ): Map<string, ComparableLawArticle> {

    const result = new Map<string, ComparableLawArticle>();

    for (const article of list) {

      if (
        !article.titulo_lei?.trim() ||
        !article.numero_artigo?.trim() ||
        !article.texto_artigo?.trim()
      ) {
        issues.push(origin + ': incomplete article');
        continue;
      }

      const key = articleKey(article);

      if (result.has(key)) {
        duplicates.push(origin + ': ' + key);
        continue;
      }

      result.set(key, article);
    }

    return result;
  }

  const importedMap = index(imported, 'imported');
  const officialMap = index(official, 'official');

  if (!imported.length || !official.length) {
    issues.push('Empty document');
  }

  const keys = new Set([
    ...importedMap.keys(),
    ...officialMap.keys()
  ]);

  for (const key of keys) {

    const local = importedMap.get(key);
    const remote = officialMap.get(key);
    const reference = local ?? remote;

    if (!reference) continue;

    let status: ArticleComparisonStatus;

    if (!local) {
      status = 'missing';
    } else if (!remote) {
      status = 'extra';
    } else if (local.texto_artigo === remote.texto_artigo) {
      status = 'identical';
    } else if (
      normalizeComparisonText(local.texto_artigo) ===
      normalizeComparisonText(remote.texto_artigo)
    ) {
      status = 'formatting_only';
    } else {
      status = 'different';
    }

    articles.push({
      key,
      legislation: reference.titulo_lei,
      article: reference.numero_artigo,
      status,
      importedText: local?.texto_artigo,
      officialText: remote?.texto_artigo
    });
  }

  const count = (status: ArticleComparisonStatus) =>
    articles.filter(article => article.status === status).length;

  const identical = count('identical');
  const formattingOnly = count('formatting_only');
  const different = count('different');
  const missing = count('missing');
  const extra = count('extra');

  const status: LawComparisonStatus =
    issues.length || duplicates.length
      ? 'inconclusive'
      : different || missing || extra
        ? 'divergent'
        : 'compatible';

  return {
    status,
    comparedAt: new Date().toISOString(),
    importedCount: imported.length,
    officialCount: official.length,
    identical,
    formattingOnly,
    different,
    missing,
    extra,
    duplicates,
    issues,
    articles
  };
}