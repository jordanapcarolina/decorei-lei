// LEX_ASYNC_METRICS_V1
// LEX_ABORT_CLASSIFICATION_V1
// LEX_BACKEND_DEDUP_V2
import { requestLexAi } from './lexAiTransportService';
// LEX_BACKEND_TRANSPORT_V1
import {
  isProviderAvailable,
  registerProviderResponse,
  createCooldownResponse
} from './apiRateLimitService';

// STUDIUM_RATE_LIMIT_V1

import { supabase } from './supabaseClient';

// STUDIUM_API_USAGE_V1

// STUDIUM_API_OPERATIONS_V1
export type ApiTrackingContext = {
  groupId?: string;
  fallback?: boolean;
  useBackend?: boolean;
};

type Provider = 'gemini' | 'groq';

function tokenValue(value:unknown):number|null {
  return typeof value==='number' &&
    Number.isSafeInteger(value) && value>=0
      ? value
      : null;
}

// STUDIUM_API_PERSISTENCE_V2

async function recordUsage(
  row:Record<string,unknown>,
  userId:string
) {
  try {
    console.info('[STUDIUM API] Iniciando gravacao:',row.provider);

    const {data,error}=await supabase
      .from('lex_api_usage')
      .insert({...row,user_id:userId})
      .select('id')
      .single();

    if(error){
      console.error('[STUDIUM API] Falha na gravacao:',{
        code:error.code,
        message:error.message,
        details:error.details,
        hint:error.hint
      });
      return;
    }

    console.info(
      '[STUDIUM API] Consumo gravado com sucesso:',
      row.provider,
      data?.id
    );
  }catch(error){
    console.error(
      '[STUDIUM API] Excecao na persistencia:',
      error instanceof Error?error.message:'Erro desconhecido'
    );
  }
}
async function executeTrackedAiFetch(
  operation:string,
  input:RequestInfo|URL,
  init?:RequestInit,
  tracking?:ApiTrackingContext,
  expectedOwner?: string
):Promise<Response> {

  const address=typeof input==='string'
    ?input
    :input instanceof URL
      ?input.href
      :input.url;

  const url=new URL(address,window.location.href);

  let provider:Provider;

  if(url.hostname==='generativelanguage.googleapis.com'){
    provider='gemini';
  }else if(url.hostname==='api.groq.com'){
    provider='groq';
  }else{
    if (tracking?.useBackend) {
      throw new Error('Provedor de IA não suportado.');
    }
    return fetch(input,init);
  }

  if (!isProviderAvailable(provider)) {
    return createCooldownResponse(provider);
  }

  if (navigator.onLine === false) {
    throw new Error('Sem conexão com a internet. Reconecte antes de solicitar uma resposta do LEX.');
  }

  let model='Nao identificado';

  if(provider==='gemini'){
    model=url.pathname.match(/\/models\/([^:]+)/)?.[1]??model;
  }else{
    try{
      if(typeof init?.body==='string'){
        const body=JSON.parse(init.body);
        if(typeof body.model==='string')model=body.model;
      }
    }catch{
      // Preservar a chamada original.
    }
  }

  let userId:string|undefined;

  try{
    const {data}=await supabase.auth.getSession();
    userId=data.session?.user.id; if(!userId) console.warn('[STUDIUM API] Sessao ausente; consumo nao registrado.');
  }catch{
    // Falhas de monitoramento nao bloqueiam a IA.
  }

  if (expectedOwner && userId !== expectedOwner) {
    throw new Error('A sessão foi alterada.');
  }

  console.info('[STUDIUM API] Requisicao iniciada:',provider,operation); const started=performance.now();

  let response:Response;

  try{
    if (!isProviderAvailable(provider)) {
      return createCooldownResponse(provider);
    }

    // LEX08: timeout inside shared execution, preserving request deduplication.
    const controller = new AbortController();
    const external = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const forwardAbort = () => controller.abort();
    if (external?.aborted) controller.abort();
    else external?.addEventListener('abort', forwardAbort, { once: true });
    const timeout = window.setTimeout(() => controller.abort(), 120000);
    let streamingResponse = false;
    try {
      // LEX_BACKEND_ENFORCED_V2
      {
        if (!userId) {
          throw new Error('Sessão autenticada indisponível.');
        }

        if (typeof init?.body !== 'string') {
          throw new Error('Corpo da requisição inválido.');
        }

        if (model === 'Nao identificado') {
          throw new Error('Modelo de IA não identificado.');
        }

        const payload = JSON.parse(init.body);

        response = await requestLexAi(
          provider,
          model,
          payload,
          controller.signal,
          userId
        );
      }
      // Keep the deadline active until the provider response body is received.
      streamingResponse = Boolean(response.headers.get("content-type")?.includes("text/event-stream"));
      if (!streamingResponse) await response.clone().arrayBuffer();
    } catch (error) {
      if (external?.aborted) {
        throw new DOMException(
          'Solicitação cancelada.',
          'AbortError'
        );
      }

      if (controller.signal.aborted) {
        throw new DOMException(
          'Tempo limite da API de IA (120 segundos). A solicitação pode ter sido processada pelo provedor.',
          'TimeoutError'
        );
      }

      throw error;
    } finally {
      window.clearTimeout(timeout);
      if (!streamingResponse) external?.removeEventListener('abort', forwardAbort);
    }

    if (init?.signal?.aborted ||
        (input instanceof Request && input.signal.aborted)) {
      throw new DOMException(
        'Solicitação cancelada.',
        'AbortError'
      );
    }

    registerProviderResponse(provider,response);
  }catch(error){
    if(userId){
      void recordUsage({
        provider,
        model,
        operation,
        request_group_id:tracking?.groupId??null,
        is_fallback:tracking?.fallback??null,
        status:'error',
        http_status:null,
        duration_ms:Math.round(performance.now()-started),
        input_tokens:null,
        output_tokens:null,
        total_tokens:null,
        estimated_cost_usd:null
      },userId);
    }

    throw error;
  }

  console.info('[STUDIUM API] Status HTTP:',provider,response.status); const duration=Math.round(performance.now()-started);

  if(userId){
    const owner=userId;

    void (async()=>{
      let inputTokens:number|null=null;
      let outputTokens:number|null=null;
      let totalTokens:number|null=null;
      let cachedTokens:number|null=null;
      let reasoningTokens:number|null=null;

      try{
        const copy=response.clone();
        let data: { usageMetadata?: Record<string, unknown>; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; total_tokens?: unknown; prompt_tokens_details?: { cached_tokens?: unknown }; completion_tokens_details?: { reasoning_tokens?: unknown } } };
        if(copy.headers.get('content-type')?.includes('text/event-stream')){
          const raw=await copy.text();
          data={};
          for(const line of raw.split(/\r?\n/)){
            if(!line.startsWith('data:'))continue;
            try{const event=JSON.parse(line.slice(5));
              if(event.usageMetadata)data.usageMetadata=event.usageMetadata;
              if(event.usage || event.x_groq?.usage)data.usage=event.usage??event.x_groq.usage;
            }catch{/* terminal marker */}
          }
        }else data=await copy.json();

        if(provider==='gemini'){
          inputTokens=tokenValue(data?.usageMetadata?.promptTokenCount);
          outputTokens=tokenValue(data?.usageMetadata?.candidatesTokenCount);
          totalTokens=tokenValue(data?.usageMetadata?.totalTokenCount);
          cachedTokens=tokenValue(
            data?.usageMetadata?.cachedContentTokenCount
          );
          reasoningTokens=tokenValue(
            data?.usageMetadata?.thoughtsTokenCount
          );
        }else{
          inputTokens=tokenValue(data?.usage?.prompt_tokens);
          outputTokens=tokenValue(data?.usage?.completion_tokens);
          totalTokens=tokenValue(data?.usage?.total_tokens);
          cachedTokens=tokenValue(
            data?.usage?.prompt_tokens_details?.cached_tokens
          );
          reasoningTokens=tokenValue(
            data?.usage?.completion_tokens_details?.reasoning_tokens
          );
        }
      }catch{
        // Metadados ausentes permanecem nulos.
      }

      await recordUsage({
        provider,
        model,
        operation,
        request_group_id:tracking?.groupId??null,
        is_fallback:tracking?.fallback??null,
        status:init?.signal?.aborted?'error':response.ok?'success':'error',
        http_status:response.status,
        duration_ms:duration,
        input_tokens:inputTokens,
        output_tokens:outputTokens,
        total_tokens:totalTokens,
        cached_input_tokens:cachedTokens,
        reasoning_tokens:reasoningTokens,
        rate_limit_metadata:Object.fromEntries(
          [
            'x-ratelimit-limit-requests',
            'x-ratelimit-remaining-requests',
            'x-ratelimit-limit-tokens',
            'x-ratelimit-remaining-tokens',
            'x-ratelimit-reset-requests',
            'x-ratelimit-reset-tokens',
            'retry-after'
          ].flatMap(key=>{
            const value=response.headers.get(key);
            return value===null?[]:[[key,value]];
          })
        ),
        estimated_cost_usd:null
      },owner);
    })().catch(() => {
      console.warn('[STUDIUM API] Falha no monitoramento assincrono.');
    });
  }

  return response;
}

// STUDIUM_API_DEDUP_V1

const pendingAiRequests = new Map<
  string,
  Promise<Response>
>();

export async function trackedAiFetch(
  operation: string,
  input: RequestInfo | URL,
  init?: RequestInit,
  tracking?: ApiTrackingContext
): Promise<Response> {

  const execute = (expectedOwner?: string) =>
    executeTrackedAiFetch(
      operation,
      input,
      init,
      tracking,
      expectedOwner
    );

  // Requisicoes com cancelamento independente
  // nao devem compartilhar a mesma promessa.
  if (
    init?.signal ||
    typeof init?.body !== 'string' ||
    input instanceof Request ||
    init?.credentials ||
    init?.cache ||
    init?.mode ||
    init?.redirect ||
    init?.integrity ||
    init?.referrer ||
    init?.referrerPolicy ||
    init?.keepalive ||
    !globalThis.crypto?.subtle
  ) {
    return execute();
  }

  const address = typeof input === 'string'
    ? input
    : input.href;

  const url = new URL(
    address,
    window.location.href
  );

  const supported =
    url.hostname === 'api.groq.com' ||
    url.hostname ===
      'generativelanguage.googleapis.com';

  if (
    !supported ||
    (init?.method || 'GET').toUpperCase() !== 'POST'
  ) {
    return execute();
  }

  let key: string;
  let dedupOwner: string;

  try {
    const { data } = await supabase.auth.getSession();
    const owner = data.session?.user.id;

    if (!owner) {
      return execute();
    }

    dedupOwner = owner;

    const headers: Array<[string, string]> = [];

    new Headers(init.headers).forEach(
      (value, name) => headers.push([name, value])
    );

    headers.sort(
      (a, b) => a[0].localeCompare(b[0])
    );

    const material = JSON.stringify([
      owner,
      operation,
      url.href,
      headers,
      init.body,
      tracking?.groupId ?? null,
      tracking?.fallback ?? null,
      tracking?.useBackend ?? false
    ]);

    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(material)
    );

    key = Array.from(
      new Uint8Array(digest),
      byte => byte.toString(16).padStart(2, '0')
    ).join('');

  } catch {
    return execute();
  }

  const existing = pendingAiRequests.get(key);

  if (existing) {
    const shared = await existing;

    const { data, error } = await supabase.auth.getSession();

    if (error || data.session?.user.id !== dedupOwner) {
      throw new Error('A sessão foi alterada.');
    }

    return shared.clone();
  }

  const pending = execute(dedupOwner);

  pendingAiRequests.set(key, pending);

  try {
    const response = await pending;

    const { data, error } = await supabase.auth.getSession();

    if (error || data.session?.user.id !== dedupOwner) {
      throw new Error('A sessão foi alterada.');
    }

    return response.clone();
  } finally {
    if (pendingAiRequests.get(key) === pending) {
      pendingAiRequests.delete(key);
    }
  }
}

export function getPendingAiRequestCount(): number {
  return pendingAiRequests.size;
}

// LEX_BACKEND_ONLY_FETCH_V1
export function trackedBackendAiFetch(
  ...args: Parameters<typeof trackedAiFetch>
): ReturnType<typeof trackedAiFetch> {
  const [operation, input, init, tracking] = args;

  return trackedAiFetch(
    operation,
    input,
    init,
    {
      ...tracking,
      useBackend: true
    }
  );
}
