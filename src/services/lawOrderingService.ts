// LAW_ORDERING_V1

export interface OrderableLawArticle {
  numero_artigo: string;
  titulo_lei?: string;
  sourceOrder?: number;
  source_order?: number | null;
  law_identifier?: string | null;
  law_version?: string | null;
}

export function parseLawArticleNumber(value: string) {

  const normalized = value
    .trim()
    .replace(/^(?:Art\.|Artigo)\s*/i, '')
    .replace(/[º°]/g, '')
    .replace(/[–—]/g, '-')
    .trim();

  const match = normalized.match(
    /^(\d+)(?:\s*-\s*([A-Z]+))?[.]?$/i
  );

  if (!match) {
    return {
      valid: false,
      number: Number.MAX_SAFE_INTEGER,
      suffix: ''
    };
  }

  return {
    valid: true,
    number: Number(match[1]),
    suffix: (match[2] || '').toUpperCase()
  };
}

export function compareLawArticleNumbers(
  left: string,
  right: string
): number {

  const a = parseLawArticleNumber(left);
  const b = parseLawArticleNumber(right);

  if (a.valid !== b.valid) {
    return a.valid ? -1 : 1;
  }

  if (a.number !== b.number) {
    return a.number - b.number;
  }

  if (a.suffix !== b.suffix) {

    if (!a.suffix) return -1;
    if (!b.suffix) return 1;

    return a.suffix.length - b.suffix.length ||
      a.suffix.localeCompare(b.suffix, 'pt-BR');
  }

  return left.localeCompare(
    right,
    'pt-BR',
    { numeric: true }
  );
}

export function sortLawArticles<
  T extends OrderableLawArticle
>(articles: readonly T[]): T[] {

  const groups = new Map<string, T[]>();

  for (const article of articles) {

    // LAW_VERSION_ORDER_V1
    const key = JSON.stringify([
      article.law_identifier || '',
      article.titulo_lei || '',
      article.law_version || ''
    ].map(value =>
      value.trim()
        .normalize('NFC')
        .toLocaleLowerCase('pt-BR')
    ));

    const group = groups.get(key) || [];

    group.push(article);

    groups.set(key, group);
  }

  return Array.from(groups.values()).flatMap(
    group => [...group].sort((a, b) =>
      compareLawArticleNumbers(
        a.numero_artigo,
        b.numero_artigo
      ) ||
      (a.sourceOrder ?? a.source_order ?? 0) -
      (b.sourceOrder ?? b.source_order ?? 0)
    )
  );
}