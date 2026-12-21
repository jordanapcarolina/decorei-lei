import { supabase } from './supabaseClient';

export type LexAiProvider = 'groq' | 'gemini';

export async function requestLexAi(
  provider: LexAiProvider,
  model: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
  expectedUserId?: string
): Promise<Response> {
  signal?.throwIfAborted();

  const { data, error } = await supabase.auth.getSession();

  signal?.throwIfAborted();

  if (error || !data.session) {
    throw new Error('Sessão autenticada indisponível.');
  }

  if (expectedUserId && data.session.user.id !== expectedUserId) {
    throw new Error('A sessão foi alterada.');
  }

  const base = String(
    import.meta.env.VITE_SUPABASE_URL ?? ''
  ).replace(/\/+$/, '');

  const publicKey = String(
    import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''
  );

  if (!base || !publicKey) {
    throw new Error('Supabase não configurado.');
  }

  return fetch(`${base}/functions/v1/lex-ai`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: publicKey,
      Authorization: `Bearer ${data.session.access_token}`
    },
    body: JSON.stringify({ provider, model, body }),
    signal,
    redirect: 'error',
    cache: 'no-store'
  });
}