// LAW_INTEGRITY_SERVICE_V1

import { extractLawDevices } from './lawDeviceService';

interface ArticleInput {
  titulo_lei: string;
  numero_artigo: string;
  texto_artigo: string;
}

// LAW_IDENTITY_V2

export function detectLawIdentity(
  text: string,
  fileName = ''
) {

  const normalize = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[\uE000-\uF8FF]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();

  const header = normalize(
    text.slice(0, 12000)
  );

  const filename = normalize(
    fileName
      .replace(/\.pdf$/i, '')
      .replace(/[-_]+/g, ' ')
  );

  const firstArticle = header.search(
    /\bart\.\s*\d+/
  );

  const opening = firstArticle > 0
    ? header.slice(0, Math.min(firstArticle, 4000))
    : header.slice(0, 2000);

  const identities = [
    {
      pattern: /\bconstituicao(?:\s+da\s+republica\s+federativa\s+do\s+brasil|\s+federal|\s+compilad[ao])\b/,
      filename: /^(?:constituicao(?: federal| compilad[ao])?|cf(?: 88)?)(?:\s|$)/,
      title: 'Constituição Federal',
      subject: 'Direito Constitucional'
    },
    {
      pattern: /\bcodigo de processo penal\b|\bdecreto[\s-]*lei\s*n?[º°o.]?\s*3\.?689\b/,
      filename: /^(?:codigo de processo penal|cpp)(?:\s|$)/,
      title: 'Código de Processo Penal',
      subject: 'Direito Processual Penal'
    },
    {
      pattern: /\bcodigo de processo civil\b|\blei\s*n?[º°o.]?\s*13\.?105\b/,
      filename: /^(?:codigo de processo civil|cpc)(?:\s|$)/,
      title: 'Código de Processo Civil',
      subject: 'Direito Processual Civil'
    },
    {
      pattern: /\bcodigo penal\b|\bdecreto[\s-]*lei\s*n?[º°o.]?\s*2\.?848\b/,
      filename: /^(?:codigo penal|cp)(?:\s|$)/,
      title: 'Código Penal',
      subject: 'Direito Penal'
    },
    {
      pattern: /\bcodigo civil\b|\blei\s*n?[º°o.]?\s*10\.?406\b/,
      filename: /^(?:codigo civil|cc)(?:\s|$)/,
      title: 'Código Civil',
      subject: 'Direito Civil'
    },
    {
      pattern: /\bcodigo tributario nacional\b|\blei\s*n?[º°o.]?\s*5\.?172\b/,
      filename: /^(?:codigo tributario nacional|ctn)(?:\s|$)/,
      title: 'Código Tributário Nacional',
      subject: 'Direito Tributário'
    },
    {
      pattern: /\blei maria da penha\b|\blei\s*n?[º°o.]?\s*11\.?340\b/,
      filename: /^lei maria da penha(?:\s|$)/,
      title: 'Lei Maria da Penha',
      subject: 'Direito Penal'
    },
    {
      pattern: /\blei\s*n?[º°o.]?\s*10\.?261\b/,
      filename: /^(?:lei\s*10\.?261|estatuto dos funcionarios publicos)(?:\s|$)/,
      title: 'Lei Estadual nº 10.261/1968',
      subject: 'Direito Administrativo'
    },
    {
      pattern: /\bestatuto da advocacia\b|\blei\s*n?[º°o.]?\s*8\.?906\b/,
      filename: /^(?:estatuto da advocacia|estatuto da oab|lei\s*8\.?906)(?:\s|$)/,
      title: 'Estatuto da Advocacia e da OAB',
      subject: 'Estatuto e Ética'
    },
    {
      pattern: /\bcodigo de defesa do consumidor\b|\blei\s*n?[º°o.]?\s*8\.?078\b/,
      filename: /^(?:codigo de defesa do consumidor|cdc)(?:\s|$)/,
      title: 'Código de Defesa do Consumidor',
      subject: 'Direito do Consumidor'
    },
    {
      pattern: /\bestatuto da crianca e do adolescente\b|\blei\s*n?[º°o.]?\s*8\.?069\b/,
      filename: /^(?:estatuto da crianca e do adolescente|eca)(?:\s|$)/,
      title: 'Estatuto da Criança e do Adolescente',
      subject: 'Direito da Criança e do Adolescente'
    },
    {
      pattern: /\bconsolidacao das leis do trabalho\b|\bdecreto[\s-]*lei\s*n?[º°o.]?\s*5\.?452\b/,
      filename: /^(?:consolidacao das leis do trabalho|clt)(?:\s|$)/,
      title: 'Consolidação das Leis do Trabalho',
      subject: 'Direito do Trabalho'
    },
    {
      pattern: /\blei de execucao penal\b|\blei\s*n?[º°o.]?\s*7\.?210\b/,
      filename: /^(?:lei de execucao penal|lep)(?:\s|$)/,
      title: 'Lei de Execução Penal',
      subject: 'Direito Penal'
    }
  ];

  const openingMatches = identities.filter(
    item => item.pattern.test(opening)
  );

  const fileMatches = identities.filter(
    item => item.filename.test(filename)
  );

  const makeResult = (
    item: typeof identities[number]
  ) => ({
    title: item.title,
    subject: item.subject
  });

  // Uma identidade clara no cabecalho tem prioridade.
  if (openingMatches.length === 1) {

    const primary = openingMatches[0];

    // Nome de arquivo conflitante exige conferencia.
    if (
      fileMatches.length === 1 &&
      fileMatches[0].title !== primary.title
    ) {
      return null;
    }

    return makeResult(primary);
  }

  // Nome do arquivo pode resolver um cabecalho ambiguo,
  // desde que exista evidencia correspondente no texto.
  if (fileMatches.length === 1) {

    const candidate = fileMatches[0];

    if (candidate.pattern.test(header)) {
      return makeResult(candidate);
    }

    if (
      candidate.title === 'Constituição Federal' &&
      /constituicao/.test(opening) &&
      /republica federativa do brasil|direitos e garantias fundamentais|preambulo/.test(header) &&
      openingMatches.length === 0
    ) {
      return makeResult(candidate);
    }
  }

  if (openingMatches.length > 1) {
    return null;
  }

  // Identificacao generica de atos normativos.
  // A materia desconhecida nao sera inventada.

  const originalHeader = text
    .slice(0, 5000)
    .replace(/[\uE000-\uF8FF]/g, '');

  const generic = originalHeader.match(
    /^[ \t]*(Lei(?:[ \t]+Complementar)?|Decreto(?:-Lei)?|Resolução|Provimento|Portaria)[ \t]+(?:n[º°o.]?[ \t]*)?(\d[\d.]*(?:\/\d{4})?)(?=[ \t,.\r\n]|$)/im
  );

  if (generic) {

    const kind = generic[1].toLowerCase();

    const title =
      kind.charAt(0).toUpperCase() +
      kind.slice(1) +
      ' nº ' +
      generic[2];

    return {
      title,
      subject: ''
    };
  }

  return null;
}

export function buildLawIntegrityReport(
  articles: ArticleInput[]
) {

  const warnings: string[] = [];
  const duplicates: string[] = [];
  const gaps: string[] = [];

  const groups = new Map<string, ArticleInput[]>();
  const seen = new Set<string>();

  let totalDevices = 0;
  let revokedDevices = 0;

  for (const article of articles) {

    const title = article.titulo_lei.trim();

    const key = JSON.stringify([
      title.toLowerCase(),
      article.numero_artigo
        .replace(/[º°\s]/g, '')
        .toLowerCase()
    ]);

    if (seen.has(key)) {
      duplicates.push(
        `${title}: ${article.numero_artigo}`
      );
    }

    seen.add(key);

    const group = groups.get(title) || [];

    group.push(article);
    groups.set(title, group);

    const structure = extractLawDevices(
      article.numero_artigo,
      article.texto_artigo
    );

    totalDevices += structure.totalDevices;
    revokedDevices += structure.revokedDevices;

    warnings.push(
      ...structure.warnings.map(
        warning => `${title}: ${warning}`
      )
    );
  }

  for (const [title, group] of groups) {

    const numbers = new Set<number>();

    let previous = 0;

    for (const article of group) {

      const match = article.numero_artigo.match(
        /^Art\.\s*(\d+)[º°]?(?:-[A-Z]+)?$/i
      );

      if (!match) continue;

      const number = Number(match[1]);

      if (!Number.isSafeInteger(number)) continue;

      if (previous && number < previous) {
        warnings.push(
          `${title}: ordem inesperada em ${article.numero_artigo}.`
        );
      }

      previous = number;

      if (!/-[A-Z]+$/i.test(article.numero_artigo)) {
        numbers.add(number);
      }
    }

    const ordered = [...numbers].sort((a,b) => a-b);

    for (let i = 1; i < ordered.length; i++) {

      const first = ordered[i-1] + 1;
      const last = ordered[i] - 1;

      if (last < first) continue;

      gaps.push(
        first === last
          ? `${title}: Art. ${first}`
          : `${title}: Arts. ${first} a ${last}`
      );
    }
  }

  return {
    totalArticles: articles.length,
    totalLegislations: groups.size,
    totalDevices,
    revokedDevices,
    duplicates,
    gaps,
    warnings: [...new Set(warnings)]
  };
}