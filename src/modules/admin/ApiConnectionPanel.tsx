import { Button as DSButton } from "../../components/ui/designSystem";
import { useState,useEffect } from 'react';
import { supabase } from '../../services/supabaseClient';
import { trackedAiFetch } from '../../services/apiUsageService';

type Provider='gemini'|'groq';

type UsageRow={
  provider:string;
  model:string;
  operation:string;
  is_fallback:boolean|null;
  status:string;
  http_status:number|null;
  rate_limit_metadata:Record<string,string>|null;
  created_at:string;
};

const providers=[
  {
    id:'gemini' as Provider,
    label:'Gemini',
    model:'gemini-3.5-flash-lite'
  },
  {
    id:'groq' as Provider,
    label:'Groq',
    model:'qwen/qwen3.8-27b'
  }
];

const headers=[
  ['x-ratelimit-limit-requests','Limite de requisições'],
  ['x-ratelimit-remaining-requests','Requisições restantes'],
  ['x-ratelimit-limit-tokens','Limite de tokens'],
  ['x-ratelimit-remaining-tokens','Tokens restantes'],
  ['x-ratelimit-reset-requests','Reinício de requisições'],
  ['x-ratelimit-reset-tokens','Reinício de tokens'],
  ['retry-after','Tempo de espera informado']
] as const;

// LEX_ADMIN_BACKEND_TEST_V1
async function testProvider(provider:Provider){
  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(), 130000
  );

  try {
    const gemini = provider === 'gemini';

    const model = gemini
      ? 'gemini-3.5-flash-lite'
      : 'qwen/qwen3.8-27b';

    const address = gemini
      ? `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
      : 'https://api.groq.com/openai/v1/chat/completions';

    const payload = gemini
      ? {
          contents: [{
            parts: [{ text: 'Responda apenas OK.' }]
          }],
          generationConfig: {
            maxOutputTokens: 512,
            temperature: 0
          }
        }
      : {
          model,
          messages: [{
            role: 'user',
            content: 'Responda apenas OK.'
          }],
          max_completion_tokens: 512,
          temperature: 0
        };

    const response = await trackedAiFetch(
      'Teste de conexao',
      address,
      {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      },
      {
        fallback: false,
        useBackend: true
      }
    );

    const data = await response.json().catch(() => null);

    if (response.ok) {
      const answer = gemini
        ? data?.candidates?.[0]?.content?.parts
            ?.filter((part: { thought?: boolean }) => !part.thought)
            ?.map((part: { text?: string }) => part.text ?? '')
            ?.join('')
        : data?.choices?.[0]?.message?.content;

      if (typeof answer !== 'string' || !answer.trim()) {
        return 'HTTP 200 via backend, mas sem resposta textual.';
      }

      return 'Conexão HTTP confirmada: 200 via backend Supabase. Resposta recebida.';
    }

    const rawCode = data?.error?.code;

    const code =
      typeof rawCode === 'string' &&
      /^[A-Z0-9_-]{1,80}$/.test(rawCode)
        ? ' [' + rawCode + ']'
        : '';

    const descriptions: Record<number, string> = {
      400: 'Requisição rejeitada',
      401: 'Autenticação ou credencial inválida',
      403: 'Acesso negado',
      404: 'Modelo ou recurso indisponível',
      429: 'Limite de requisições atingido',
      500: 'Falha interna',
      502: 'Falha na comunicação com o provedor',
      503: 'Serviço temporariamente indisponível',
      504: 'Tempo limite do backend'
    };

    return 'HTTP ' + response.status + ' — ' +
      (descriptions[response.status] ?? 'Falha na requisição') +
      code;

  } catch (error) {
    return error instanceof Error && error.name === 'AbortError'
      ? 'Tempo limite da requisição atingido.'
      : 'Não foi possível estabelecer a conexão autenticada.';
  } finally {
    window.clearTimeout(timeout);
  }
}
export function ApiConnectionPanel(){
  const [rows,setRows]=useState<UsageRow[]>([]);
  const [loading,setLoading]=useState(true);
  const [testing,setTesting]=useState<Provider|null>(null);
  const [feedback,setFeedback]=useState<
    Partial<Record<Provider,string>>
  >({});
  const [error,setError]=useState('');

  async function load(){
    setLoading(true);
    setError('');

    try{
      const {data:auth,error:authError}=
        await supabase.auth.getSession();

      if(authError)throw authError;

      const userId=auth.session?.user.id;

      if(!userId)throw new Error('Sessão indisponível.');

      const {data,error:queryError}=await supabase
        .from('lex_api_usage')
        .select(
          'provider,model,operation,is_fallback,status,http_status,rate_limit_metadata,created_at'
        )
        .eq('user_id',userId)
        .order('created_at',{ascending:false})
        .order('id',{ascending:false})
        .limit(200);

      if(queryError)throw queryError;

      setRows((data??[]) as UsageRow[]);
    }catch{
      setRows([]);
      setError('Não foi possível carregar os indicadores.');
    }finally{
      setLoading(false);
    }
  }

  useEffect(()=>{void load();},[]);

  async function test(provider:Provider){
    if(testing)return;

    setTesting(provider);

    try{
      const result=await testProvider(provider);

      setFeedback(previous=>({
        ...previous,
        [provider]:result
      }));

      await load();
    }finally{
      setTesting(null);
    }
  }

  return (
    <section className="w-full min-w-0 max-w-full space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold text-white">
          Conexões e limites dos provedores
        </h3>

        <DSButton
          type="button"
          disabled={loading||testing!==null}
          onClick={()=>void load()}
          className="rounded-lg bg-sky-500/15 px-3 py-2 text-sm text-sky-300 disabled:opacity-50"
        >
          Atualizar conexões
        </DSButton>
      </div>

      {error&&(
        <p className="break-words text-sm text-red-300">
          {error}
        </p>
      )}

      {loading&&(
        <p className="text-sm text-slate-400">
          Carregando indicadores...
        </p>
      )}

      <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
        {providers.map(provider=>{
          const items=rows.filter(row=>
            row.provider===provider.id&&
            row.model===provider.model
          );

          const latest=items[0];

          const limits=items.find(row=>
            row.rate_limit_metadata&&
            Object.keys(row.rate_limit_metadata).length>0
          );

          const fallback=items.filter(
            row=>row.is_fallback===true
          );

          const unknown=items.filter(
            row=>row.is_fallback===null
          );

          return (
            <details
              key={provider.id}
              className="min-w-0 rounded-xl bg-[#192330] p-3 sm:p-4"
            >
              <summary className="cursor-pointer font-semibold text-white">
                {provider.label} — Conexão
              </summary>

              <div className="mt-4 min-w-0 space-y-3 text-sm text-slate-300">
                <p className="break-words text-slate-400">
                  {provider.model}
                </p>

                <DSButton
                  type="button"
                  disabled={testing!==null}
                  onClick={()=>void test(provider.id)}
                  className="max-w-full rounded-lg bg-sky-500/15 px-3 py-2 text-sky-300 disabled:opacity-50"
                >
                  {testing===provider.id
                    ?'Testando...'
                    :'Testar conexão'}
                </DSButton>

                {feedback[provider.id]&&(
                  <p role="status" className="break-words">
                    {feedback[provider.id]}
                  </p>
                )}

                <dl className="grid min-w-0 grid-cols-2 gap-3">
                  <dt>Último status registrado</dt>
                  <dd className="break-words text-right">
                    {latest
                      ?latest.http_status??'Falha de rede'
                      :'Sem registros'}
                  </dd>

                  <dt>Chamadas em fallback</dt>
                  <dd className="text-right">
                    {error||loading?'Indisponível':fallback.length}
                  </dd>

                  <dt>Fallback com sucesso HTTP</dt>
                  <dd className="text-right">
                    {error||loading?'Indisponível':
                      fallback.filter(r=>r.status==='success').length}
                  </dd>

                  <dt>Classificação desconhecida</dt>
                  <dd className="text-right">
                    {error||loading?'Indisponível':unknown.length}
                  </dd>
                </dl>

                <h4 className="font-medium text-white">
                  Últimos limites informados
                </h4>

                {limits?(
                  <>
                    <dl className="grid min-w-0 grid-cols-2 gap-3">
                      {headers.map(([key,label])=>{
                        const value=limits.rate_limit_metadata?.[key];

                        if(value===undefined)return null;

                        return (
                          <div key={key} className="contents">
                            <dt className="break-words">{label}</dt>
                            <dd className="break-all text-right">
                              {value}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>

                    <p className="text-xs text-slate-400">
                      Registrado em {
                        new Date(limits.created_at)
                          .toLocaleString('pt-BR')
                      }.
                      Os valores podem ter mudado.
                    </p>
                  </>
                ):(
                  <p className="text-slate-400">
                    Nenhum limite disponibilizado nas respostas.
                  </p>
                )}
              </div>
            </details>
          );
        })}
      </div>

      <p className="break-words text-xs leading-relaxed text-slate-400">
        Indicadores baseados nas últimas 200 requisições
        registradas, considerando os modelos atuais.
        Os testes são manuais, consomem uma requisição
        de API e podem gerar cobrança.
        Nenhum dado de estudo é enviado nos testes.
        Limites dos provedores não são atualizados em tempo real.
      </p>
    </section>
  );
}