import type {
  LawArticleItem,
  QuestionPayload,
  LegalDeviceReference,
} from '../types';

function normalizeLaw(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeArticle(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/^art(?:igo)?\.?\s*/i, '')
    .replace(/[º°\s]/g, '');
}

export function findLegalArticle(
  device: LegalDeviceReference,
  laws: LawArticleItem[]
): LawArticleItem | undefined {

  const legislation = normalizeLaw(device.legislation);
  const article = normalizeArticle(device.article);

  if (!legislation || !article) return undefined;

  const matches = laws.filter(law => {
    const names = [
      law.titulo_lei,
      law.law_identifier ?? '',
    ].map(normalizeLaw);

    return (
      names.includes(legislation) &&
      normalizeArticle(law.numero_artigo) === article
    );
  });

  // Nunca selecionar uma versao por suposicao.
  if (!device.lawVersion?.trim()) return undefined;

  const versionMatches = matches.filter(law =>
    normalizeLaw(law.law_version ?? '') ===
    normalizeLaw(device.lawVersion ?? '')
  );

  if (versionMatches.length !== 1) return undefined;

  const law = versionMatches[0];

  if (
    law.is_revoked === true ||
    law.is_verified !== true ||
    !law.verified_at ||
    !law.official_source?.trim() ||
    !law.texto_artigo?.trim()
  ) {
    return undefined;
  }

  return law;
}

// LEGAL_LINKING_V1
export function linkQuestionLegalContent(
  payload: QuestionPayload,
  laws: LawArticleItem[]
): QuestionPayload {

  const classification = payload.legalClassification;
  const analysis = payload.lexAnalysis;

  if (!classification || !analysis) return payload;

  if (
    classification.status !== 'identified' &&
    classification.status !== 'verified'
  ) {
    return payload;
  }

  if (
    analysis.status !== 'ready' ||
    payload.answerConfirmed !== true ||
    typeof payload.correctIndex !== 'number' ||
    payload.correctIndex < 0 ||
    analysis.correctLetter !==
      String.fromCharCode(65 + payload.correctIndex)
  ) {
    return payload;
  }

  const primaryDevices = classification.devices.filter(
    device => device.role === 'primary'
  );

  if (primaryDevices.length !== 1) return payload;

  const primaryLaw = findLegalArticle(
    primaryDevices[0],
    laws
  );

  const devices = classification.devices.map(device => {
    const law = findLegalArticle(device, laws);

    return {
      ...device,
      lawArticleId: law?.id,
      lawVersion: law?.law_version ?? device.lawVersion,
      source: law?.official_source ?? undefined,
      verified: Boolean(law),
    };
  });

  return {
    ...payload,

    legalClassification: {
      ...classification,
      status: devices.every(device => device.verified)
        ? 'verified'
        : 'identified',
      devices,
    },

    lexAnalysis: {
      ...analysis,
      articleText: primaryLaw?.texto_artigo,
      lawReference: primaryLaw
        ? `${primaryLaw.titulo_lei} - ${primaryLaw.numero_artigo}`
        : analysis.lawReference,
      lawSource: primaryLaw?.official_source ?? undefined,
      lawVersion: primaryLaw?.law_version ?? undefined,
      lawVerified: Boolean(primaryLaw),
    },
  };
}