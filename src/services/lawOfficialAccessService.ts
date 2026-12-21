// LAW_OFFICIAL_ACCESS_V1

export interface OfficialAccessDependencies {
  authenticate: (
    token: string
  ) => Promise<{ id: string } | null>;

  authorize: (
    userId: string
  ) => Promise<boolean>;

  allowRequest: (
    userId: string
  ) => Promise<boolean>;

  retrieve: (
    sourceUrl: string
  ) => Promise<unknown>;
}

function json(
  status: number,
  data: unknown
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

async function readLimitedBody(
  request: Request
): Promise<string> {
  const limit = 4096;

  if (!request.body) {
    throw new Error('Missing body');
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;
      if (!value) continue;

      total += value.byteLength;

      if (total > limit) {
        await reader.cancel();
        throw new Error('Body too large');
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder('utf-8', {
    fatal: true
  }).decode(bytes);
}

export async function handleOfficialSourceRequest(
  request: Request,
  deps: OfficialAccessDependencies
): Promise<Response> {

  if (request.method !== 'POST') {
    return json(405, {
      error: 'METHOD_NOT_ALLOWED'
    });
  }

  const authorization =
    request.headers.get('authorization') || '';

  const token = /^Bearer ([^\s]+)$/i
    .exec(authorization)?.[1];

  if (!token || token.length > 8192) {
    return json(401, {
      error: 'AUTHENTICATION_REQUIRED'
    });
  }

  let user: { id: string } | null;

  try {
    user = await deps.authenticate(token);
  } catch {
    return json(503, {
      error: 'AUTHENTICATION_UNAVAILABLE'
    });
  }

  if (!user?.id) {
    return json(401, {
      error: 'INVALID_SESSION'
    });
  }

  try {
    if ((await deps.authorize(user.id)) !== true) {
      return json(403, {
        error: 'ADMIN_ACCESS_REQUIRED'
      });
    }

    if ((await deps.allowRequest(user.id)) !== true) {
      return json(429, {
        error: 'REQUEST_LIMIT_REACHED'
      });
    }
  } catch {
    return json(503, {
      error: 'ACCESS_CONTROL_UNAVAILABLE'
    });
  }

  const contentType =
    request.headers.get('content-type') || '';

  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return json(415, {
      error: 'INVALID_CONTENT_TYPE'
    });
  }

  let body: unknown;

  try {
    body = JSON.parse(await readLimitedBody(request));
  } catch {
    return json(400, {
      error: 'INVALID_REQUEST_BODY'
    });
  }

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !('sourceUrl' in body) ||
    typeof body.sourceUrl !== 'string' ||
    !body.sourceUrl.trim() ||
    body.sourceUrl.length > 2048
  ) {
    return json(400, {
      error: 'INVALID_SOURCE_URL'
    });
  }

  try {
    const document = await deps.retrieve(body.sourceUrl);

    return json(200, {
      status: 'retrieved',
      document
    });

  } catch {
    return json(502, {
      status: 'inconclusive',
      error: 'OFFICIAL_SOURCE_UNAVAILABLE'
    });
  }
}