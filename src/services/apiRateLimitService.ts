export type AiProvider = 'groq' | 'gemini';

type RateLimitState = {
  blockedUntil: number;
  consecutiveErrors: number;
};

const states: Record<AiProvider, RateLimitState> = {
  groq: {
    blockedUntil: 0,
    consecutiveErrors: 0
  },
  gemini: {
    blockedUntil: 0,
    consecutiveErrors: 0
  }
};

export function getProviderCooldown(
  provider: AiProvider
): number {
  return Math.max(
    0,
    states[provider].blockedUntil - Date.now()
  );
}

export function isProviderAvailable(
  provider: AiProvider
): boolean {
  return getProviderCooldown(provider) === 0;
}

function parseRetryAfter(
  value: string | null
): number | null {
  if (!value || !value.trim()) return null;

  const seconds = Number(value);

  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000;
  }

  const date = Date.parse(value);

  if (Number.isFinite(date)) {
    return Math.max(0, date - Date.now());
  }

  return null;
}

export function registerProviderResponse(
  provider: AiProvider,
  response: Response
): void {
  const state = states[provider];

  if (response.status === 429) {
    state.consecutiveErrors += 1;

    const retryAfter = parseRetryAfter(
      response.headers.get('Retry-After')
    );

    const fallback = Math.min(
      300000,
      30000 * Math.pow(
        2,
        Math.min(state.consecutiveErrors - 1, 4)
      )
    );

    const delay = Math.max(
      1000,
      retryAfter ?? fallback
    );

    state.blockedUntil = Math.max(
      state.blockedUntil,
      Date.now() + delay
    );

    console.warn(
      '[STUDIUM API] Provedor temporariamente limitado:',
      provider,
      Math.ceil(delay / 1000),
      'segundos'
    );

    return;
  }

  if (response.ok && isProviderAvailable(provider)) {
    state.consecutiveErrors = 0;
    state.blockedUntil = 0;
  }
}

export function createCooldownResponse(
  provider: AiProvider
): Response {
  const seconds = Math.max(
    1,
    Math.ceil(getProviderCooldown(provider) / 1000)
  );

  return new Response(
    JSON.stringify({
      error: {
        message: 'Provedor temporariamente limitado.',
        code: 'local_rate_limit',
        provider,
        retryAfter: seconds
      }
    }),
    {
      status: 429,
      headers: {
        'Content-Type': 'application/json',
        'Retry-After': String(seconds)
      }
    }
  );
}

export function getApiRateLimitSnapshot() {
  return {
    groq: {
      available: isProviderAvailable('groq'),
      remainingMs: getProviderCooldown('groq')
    },
    gemini: {
      available: isProviderAvailable('gemini'),
      remainingMs: getProviderCooldown('gemini')
    }
  };
}