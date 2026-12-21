// LAW_NUMERIC_DATE_GUARD_V1
// LAW_DEVICE_SUFFIX_V3

// LAW_REVOCATION_V3

export function isExplicitlyRevoked(value: string): boolean {
  const normalized = value
    .replace(/\s+/g, ' ')
    .trim();

  return /^(?:\(\s*)?revogad[oa](?:\s+(?:pel[oa]|por)\s+[^()]+)?\s*\.?\s*\)?\.?$/i
    .test(normalized);
}

export function isRevokedLawArticle(value: string): boolean {
  const body = value.replace(
    /^\s*(?:Art\.|Artigo)\s*(?:\d+[º°]?(?:[ \t]*[-–—][ \t]*[A-Z]+(?=[ \t.:]|$))?|único)[ \t]*[.:]?[ \t]*/,
    ''
  );

  return isExplicitlyRevoked(body);
}

// LAW_DEVICE_STRUCTURE_V2

export type LawDeviceType =
  | 'caput'
  | 'paragraph'
  | 'inciso'
  | 'alinea'
  | 'item';

export interface LawDevice {
  id: string;
  parentId: string | null;
  type: LawDeviceType;
  label: string;
  reference: string;
  text: string;
  position: number;
  revoked: boolean;
  themes: string[];
  subthemes: string[];
  classificationStatus: 'pending' | 'classified';
}

export interface LawDeviceExtraction {
  article: string;
  originalText: string;
  devices: LawDevice[];
  warnings: string[];
  totalDevices: number;
  activeDevices: number;
  revokedDevices: number;
}

export function extractLawDevices(
  article: string,
  originalText: string
): LawDeviceExtraction {

  const devices: LawDevice[] = [];
  const warnings: string[] = [];

  const text = originalText
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .trim();

  const body = text.replace(
    /^\s*(?:Art\.|Artigo)\s*(?:\d+[º°]?(?:\s*[-–—]\s*[A-Z]+)?|único)\s*[.:]?\s*/i,
    ''
  );

  const marker =
    /^[ \t]*(§[ \t]*\d+[º°]?(?:[ \t]*[-–—][ \t]*[A-Z]+)?\.?|Parágrafo[ \t]+único\.?|[IVXLCDM]+(?:-[A-Z]+[ \t]*(?:[-–—:]|(?=[ \t]))|[ \t]*[-–—:])|[a-z]\)|\d{1,3}[.)](?!\d))[ \t]*/gm;

  const matches = Array.from(body.matchAll(marker))
    .filter(match => {
      // LAW_NUMERIC_CONTEXT_V4
      const label = match[1].trim();

      if (!/^\d+[.)]$/.test(label)) {
        return true;
      }

      const position = match.index ?? 0;
      const before = body.slice(0, position).trimEnd();

      const explicitReference =
        /(?:\barts?\.|\bartigos?|\bn[. \t]*[\u00ba\u00b0]|\bn[. \t]*o\.|\blei|\bdecreto|\bemenda constitucional)\s*$/i;

      if (explicitReference.test(before)) {
        return false;
      }

      return true;
    });

  let currentParagraph: LawDevice | null = null;
  let currentInciso: LawDevice | null = null;
  let currentAlinea: LawDevice | null = null;

  const isRevoked = isExplicitlyRevoked;

  const createDevice = (
    type: LawDeviceType,
    label: string,
    content: string,
    parent: LawDevice | null
  ): LawDevice => {

    const position = devices.length;
    const cleanText = content.trim();

    const reference = type === 'caput'
      ? `${article}, caput`
      : parent && parent.type !== 'caput'
        ? `${parent.reference}, ${label}`
        : `${article}, ${label}`;

    const device: LawDevice = {
      id: `device-${position + 1}`,
      parentId: parent?.id ?? null,
      type,
      label,
      reference,
      text: cleanText,
      position,
      revoked: isRevoked(cleanText),
      themes: [],
      subthemes: [],
      classificationStatus: 'pending'
    };

    devices.push(device);

    if (!cleanText) {
      warnings.push(
        `${reference}: dispositivo sem texto identificado.`
      );
    }

    return device;
  };

  const firstMarker = matches[0]?.index ?? body.length;

  const caput = createDevice(
    'caput',
    'Caput',
    body.slice(0, firstMarker),
    null
  );

  matches.forEach((match, index) => {

    const start =
      (match.index ?? 0) + match[0].length;

    const end =
      matches[index + 1]?.index ?? body.length;

    const content = body.slice(start, end);

    const rawLabel = match[1].trim();

    if (/^(§|Parágrafo)/i.test(rawLabel)) {

      currentParagraph = createDevice(
        'paragraph',
        rawLabel.replace(/\.$/, ''),
        content,
        caput
      );

      currentInciso = null;
      currentAlinea = null;

      return;
    }

    if (/^[IVXLCDM]+(?:-[A-Z]+(?:\s*[-–—:])?|\s*[-–—:])$/.test(rawLabel)) {

      currentInciso = createDevice(
        'inciso',
        rawLabel.replace(/\s*[-–—:]$/, ''),
        content,
        currentParagraph ?? caput
      );

      currentAlinea = null;

      return;
    }

    if (/^[a-z]\)$/.test(rawLabel)) {

      if (!currentInciso) {
        warnings.push(
          `${article}: alínea ${rawLabel} sem inciso identificado.`
        );
      }

      currentAlinea = createDevice(
        'alinea',
        rawLabel,
        content,
        currentInciso ?? currentParagraph ?? caput
      );

      return;
    }

    if (/^\d+[.)]$/.test(rawLabel)) {

      if (!currentAlinea) {
        warnings.push(
          `${article}: item ${rawLabel} sem alínea identificada.`
        );
      }

      createDevice(
        'item',
        rawLabel,
        content,
        currentAlinea ??
          currentInciso ??
          currentParagraph ??
          caput
      );
    }
  });

  const references = new Set<string>();

  for (const device of devices) {

    if (references.has(device.reference)) {
      warnings.push(
        `Referência repetida: ${device.reference}.`
      );
    }

    references.add(device.reference);
  }

  return {
    article,
    originalText,
    devices,
    warnings,
    totalDevices: devices.length,
    activeDevices: devices.filter(
      device => !device.revoked
    ).length,
    revokedDevices: devices.filter(
      device => device.revoked
    ).length
  };
}