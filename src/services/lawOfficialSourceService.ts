// LAW_OFFICIAL_SOURCE_SECURITY_V1

const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 20000;

const OFFICIAL_ROUTES = [
  {
    host: 'www.planalto.gov.br',
    path: /^\/ccivil_03\/[a-z0-9_./-]+\.html?$/i
  }
];

export interface OfficialSourceDocument {
  sourceUrl: string;
  retrievedAt: string;
  contentType: string;
  content: string;
  byteLength: number;
}

export function validateOfficialSourceUrl(
  input: string
): URL {

  if (!input || input.length > 2048) {
    throw new Error('Invalid source URL');
  }

  const url = new URL(input.trim());

  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash
  ) {
    throw new Error('Unsupported source URL');
  }

  const allowed = OFFICIAL_ROUTES.some(
    route =>
      route.host === url.hostname &&
      route.path.test(url.pathname)
  );

  if (!allowed) {
    throw new Error('Source not authorized');
  }

  return url;
}

export async function retrieveOfficialSource(
  input: string,
  fetcher: typeof fetch = fetch
): Promise<OfficialSourceDocument> {

  const url = validateOfficialSourceUrl(input);
  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    TIMEOUT_MS
  );

  try {

    const response = await fetcher(url.toString(), {
      method: 'GET',
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
      headers: {
        Accept: 'text/html,text/plain'
      }
    });

    if (
      !response.ok ||
      response.redirected ||
      (response.url && response.url !== url.toString())
    ) {
      throw new Error('Official source unavailable');
    }

    const contentType =
      response.headers.get('content-type') || '';

    if (
      !/^(?:text\/html|text\/plain)(?:\s*;|$)/i
        .test(contentType)
    ) {
      throw new Error('Unsupported document type');
    }

    const declaredLength = Number(
      response.headers.get('content-length') || 0
    );

    if (
      !Number.isFinite(declaredLength) ||
      declaredLength < 0 ||
      declaredLength > MAX_BYTES
    ) {
      throw new Error('Document exceeds size limit');
    }

    if (!response.body) {
      throw new Error('Empty official response');
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let byteLength = 0;

    try {

      while (true) {

        const { done, value } = await reader.read();

        if (done) break;
        if (!value) continue;

        byteLength += value.byteLength;

        if (byteLength > MAX_BYTES) {
          controller.abort();
          throw new Error('Document exceeds size limit');
        }

        chunks.push(value);
      }

    } finally {
      reader.releaseLock();
    }

    if (!byteLength) {
      throw new Error('Empty official document');
    }

    const bytes = new Uint8Array(byteLength);
    let offset = 0;

    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const declaredCharset = contentType.match(
      /charset\s*=\s*["']?([a-z0-9_-]+)/i
    )?.[1];

    const header = new TextDecoder('windows-1252')
      .decode(bytes.subarray(0, 8192));

    const embeddedCharset = header.match(
      /<meta\b[^>]*charset\s*=\s*["']?([a-z0-9_-]+)/i
    )?.[1];

    const charset =
      declaredCharset || embeddedCharset || 'utf-8';

    const content = new TextDecoder(
      charset,
      { fatal: true }
    ).decode(bytes);

    if (!content.trim()) {
      throw new Error('Empty official content');
    }

    return {
      sourceUrl: url.toString(),
      retrievedAt: new Date().toISOString(),
      contentType,
      content,
      byteLength
    };

  } finally {
    clearTimeout(timeout);
  }
}