import { Button as DSButton, Input as DSInput, Select as DSSelect } from "../../components/ui/designSystem";
import { useEffect,useState } from 'react';
import { supabase } from '../../services/supabaseClient';

type Provider='gemini'|'groq';

type Settings={
  provider:Provider;
  model:string;
  billing_mode:'free'|'paid'|'unknown';
  input_price_per_million:number|null;
  output_price_per_million:number|null;
  cached_price_per_million:number|null;
  daily_request_limit:number|null;
  daily_token_limit:number|null;
  monthly_budget_usd:number|null;
  alert_percentage:number;
};

type Usage={
  provider:string;
  model:string;
  input_tokens:number|null;
  output_tokens:number|null;
  total_tokens:number|null;
  cached_input_tokens:number|null;
  reasoning_tokens:number|null;
  created_at:string;
};

const defaults:Settings[]=[
  {
    provider:'gemini',
    model:'gemini-3.5-flash-lite',
    billing_mode:'unknown',
    input_price_per_million:null,
    output_price_per_million:null,
    cached_price_per_million:null,
    daily_request_limit:null,
    daily_token_limit:null,
    monthly_budget_usd:null,
    alert_percentage:80
  },
  {
    provider:'groq',
    model:'qwen/qwen3.8-27b',
    billing_mode:'unknown',
    input_price_per_million:null,
    output_price_per_million:null,
    cached_price_per_million:null,
    daily_request_limit:null,
    daily_token_limit:null,
    monthly_budget_usd:null,
    alert_percentage:80
  }
];

const fieldClass=
  'w-full min-w-0 rounded-lg bg-[#101925] px-3 py-2 text-sm text-slate-200';

const numberFields=[
  ['input_price_per_million','Entrada por milhão (US$)'],
  ['output_price_per_million','Saída por milhão (US$)'],
  ['cached_price_per_million','Cache por milhão (US$)'],
  ['daily_request_limit','Limite diário de requisições'],
  ['daily_token_limit','Limite diário de tokens'],
  ['monthly_budget_usd','Orçamento mensal (US$)'],
  ['alert_percentage','Alerta de consumo (%)']
] as const;

function money(value:number){
  return value.toLocaleString('en-US',{
    style:'currency',
    currency:'USD',
    minimumFractionDigits:4,
    maximumFractionDigits:8
  });
}

function estimateCost(
  rows:Usage[],
  settings:Settings
):number|null{
  if(!rows.length)return 0;

  if(settings.billing_mode!=='paid')return null;

  const input=settings.input_price_per_million;
  const output=settings.output_price_per_million;
  const cache=settings.cached_price_per_million;

  if(input===null||output===null)return null;

  let total=0;

  for(const row of rows){
    if(row.input_tokens===null||row.output_tokens===null){
      return null;
    }

    if(row.cached_input_tokens===null&&cache!==null&&cache!==input){
      return null;
    }

    const cached=row.cached_input_tokens??0;

    if(cached>row.input_tokens)return null;
    if(cached>0&&cache===null)return null;

    // Nao presumir a regra de cobranca de raciocinio.
    if((row.reasoning_tokens??0)>0)return null;

    if(
      row.total_tokens!==null&&
      row.total_tokens!==row.input_tokens+row.output_tokens
    ){
      return null;
    }

    total+=(
      (row.input_tokens-cached)*input+
      cached*(cache??input)+
      row.output_tokens*output
    )/1000000;
  }

  return total;
}

export function ApiSettingsPanel(){
  const [items,setItems]=useState<Settings[]>(defaults);
  const [saved,setSaved]=useState<Settings[]>(defaults);
  const [usage,setUsage]=useState<Usage[]>([]);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [feedback,setFeedback]=useState('');
  const [partial,setPartial]=useState(false);
  const [failed,setFailed]=useState(false);

  async function load(){
    setLoading(true);
    setFeedback('');
    setPartial(false);
    setFailed(false);

    try{
      const {data:auth,error:authError}=
        await supabase.auth.getSession();

      if(authError)throw authError;

      const userId=auth.session?.user.id;

      if(!userId)throw new Error('Sessão indisponível.');

      const config=await supabase
        .from('lex_api_settings')
        .select('*')
        .eq('user_id',userId);

      if(config.error)throw config.error;

      const merged=defaults.map(item=>{
        const found=(config.data??[]).find(row=>
          row.provider===item.provider&&row.model===item.model
        );

        return found?{...item,...found}:item;
      }) as Settings[];

      setItems(merged);
      setSaved(merged);

      const now=new Date();
      const start=new Date(
        now.getFullYear(),now.getMonth(),1
      );

      const all:Usage[]=[];

      for(let offset=0;offset<20000;offset+=500){
        const result=await supabase
          .from('lex_api_usage')
          .select(
            'provider,model,input_tokens,output_tokens,total_tokens,cached_input_tokens,reasoning_tokens,created_at'
          )
          .eq('user_id',userId)
          .gte('created_at',start.toISOString())
          .lte('created_at',now.toISOString())
          .order('created_at',{ascending:false})
          .order('id',{ascending:false})
          .range(offset,offset+499);

        if(result.error)throw result.error;

        const page=(result.data??[]) as Usage[];

        all.push(...page);

        if(page.length<500)break;
        if(offset+500>=20000)setPartial(true);
      }

      setUsage(all);
    }catch{
      setFailed(true);
      setUsage([]);
      setFeedback('Não foi possível carregar as configurações e o consumo.');
    }finally{
      setLoading(false);
    }
  }

  useEffect(()=>{void load();},[]);

  function update(
    index:number,
    patch:Partial<Settings>
  ){
    setItems(previous=>previous.map((item,i)=>
      i===index?{...item,...patch}:item
    ));
  }

  async function save(){
    if(saving||failed)return;

    setSaving(true);
    setFeedback('');

    try{
      for(const item of items){
        for(const [key] of numberFields){
          const value=item[key];

          if(value===null){
            if(key==='alert_percentage'){
              throw new Error('Informe o percentual de alerta.');
            }
            continue;
          }

          if(!Number.isFinite(value)||value<0){
            throw new Error('Confira os valores informados.');
          }

          if(
            (key==='daily_request_limit'||
             key==='daily_token_limit'||
             key==='alert_percentage')&&
            (!Number.isSafeInteger(value)||value<1)
          ){
            throw new Error('Os limites devem ser inteiros positivos.');
          }

          if(key==='alert_percentage'&&value>100){
            throw new Error('O alerta deve estar entre 1 e 100%.');
          }

          if(key==='monthly_budget_usd'&&value<=0){
            throw new Error('O orçamento deve ser positivo.');
          }
        }
      }

      const {data:auth,error:authError}=
        await supabase.auth.getSession();

      if(authError)throw authError;

      const userId=auth.session?.user.id;

      if(!userId)throw new Error('Sessão indisponível.');

      const payload=items.map(item=>({
        user_id:userId,
        provider:item.provider,
        model:item.model,
        billing_mode:item.billing_mode,
        input_price_per_million:item.input_price_per_million,
        output_price_per_million:item.output_price_per_million,
        cached_price_per_million:item.cached_price_per_million,
        daily_request_limit:item.daily_request_limit,
        daily_token_limit:item.daily_token_limit,
        monthly_budget_usd:item.monthly_budget_usd,
        alert_percentage:item.alert_percentage,
        updated_at:new Date().toISOString()
      }));

      const {error}=await supabase
        .from('lex_api_settings')
        .upsert(payload,{
          onConflict:'user_id,provider,model'
        });

      if(error)throw error;

      setSaved(items.map(item=>({...item})));
      setFeedback('Configurações salvas com sucesso.');
    }catch(error){
      setFeedback(
        error instanceof Error
          ?error.message
          :'Não foi possível salvar as configurações.'
      );
    }finally{
      setSaving(false);
    }
  }

  const today=new Date();
  today.setHours(0,0,0,0);

  return (
    <section className="w-full max-w-full min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold text-white">
          Tarifas, limites e orçamento
        </h3>

        <DSButton
          type="button"
          disabled={loading||saving}
          onClick={()=>void load()}
          className="rounded-lg bg-sky-500/15 px-3 py-2 text-sm text-sky-300"
        >
          Atualizar configurações
        </DSButton>
      </div>

      {loading&&(
        <p className="text-sm text-slate-400">
          Carregando configurações...
        </p>
      )}

      {partial&&(
        <p className="text-sm text-amber-300">
          Consumo parcial: limite de 20 mil registros.
        </p>
      )}

      {!loading&&!failed&&(
        <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
          {items.map((item,index)=>{
            const config=saved[index];

            const month=usage.filter(row=>
              row.provider===config.provider&&
              row.model===config.model
            );

            const daily=month.filter(row=>
              new Date(row.created_at)>=today
            );

            const knownTokens=daily.filter(
              row=>row.total_tokens!==null
            );

            const tokens=knownTokens.reduce(
              (sum,row)=>sum+(row.total_tokens??0),0
            );

            const cost=partial
              ?null
              :estimateCost(month,config);

            const alerts=[
              {
                name:'Requisições diárias',
                value:daily.length,
                limit:config.daily_request_limit
              },
              {
                name:'Tokens diários',
                value:tokens,
                limit:config.daily_token_limit
              },
              {
                name:'Orçamento mensal',
                value:cost,
                limit:config.monthly_budget_usd
              }
            ];

            return (
              <details
                key={item.provider}
                className="w-full min-w-0 rounded-xl bg-[#192330] p-3 sm:p-4"
              >
                <summary className="cursor-pointer break-words font-semibold text-white">
                  {item.provider==='gemini'?'Gemini':'Groq'}
                  {' — Configurações'}
                </summary>

                <div className="mt-4 min-w-0 space-y-4">
                  <p className="break-words text-sm text-slate-400">
                    {item.model}
                  </p>

                  <label className="block space-y-1 text-sm text-slate-300">
                    <span>Plano da API</span>

                    <DSSelect
                      value={item.billing_mode}
                      disabled={saving}
                      onChange={e=>update(index,{
                        billing_mode:e.target.value as Settings['billing_mode']
                      })}
                      className={fieldClass}
                    >
                      <option value="unknown">Não informado</option>
                      <option value="free">Gratuito</option>
                      <option value="paid">Pago</option>
                    </DSSelect>
                  </label>

                  <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                    {numberFields.map(([key,label])=>(
                      <label
                        key={key}
                        className="min-w-0 space-y-1 text-sm text-slate-300"
                      >
                        <span className="block break-words">
                          {label}
                        </span>

                        <DSInput
                          type="number"
                          min={
                            key==='alert_percentage'||
                            key==='daily_request_limit'||
                            key==='daily_token_limit'?1:0
                          }
                          max={key==='alert_percentage'?100:undefined}
                          step={
                            key==='alert_percentage'||
                            key==='daily_request_limit'||
                            key==='daily_token_limit'?1:'any'
                          }
                          disabled={saving}
                          value={item[key]??''}
                          placeholder="Não configurado"
                          onChange={e=>update(index,{
                            [key]:e.target.value===''
                              ?key==='alert_percentage'?80:null
                              :Number(e.target.value)
                          })}
                          className={fieldClass}
                        />
                      </label>
                    ))}
                  </div>

                  <div className="space-y-3 text-sm text-slate-300">
                    <p>
                      Estimativa mensal:{' '}
                      <strong className="text-white">
                        {cost===null?'Indisponível':money(cost)}
                      </strong>
                    </p>

                    <p>
                      Requisições hoje: {daily.length}
                    </p>

                    <p>
                      Tokens hoje: {tokens.toLocaleString('pt-BR')}
                      {knownTokens.length<daily.length?' (parcial)':''}
                    </p>

                    {alerts.map(alert=>{
                      if(alert.limit===null||alert.value===null){
                        return null;
                      }

                      const percent=alert.value/alert.limit*100;

                      return (
                        <div key={alert.name} className="space-y-1">
                          <div className="flex flex-wrap justify-between gap-2">
                            <span>{alert.name}</span>
                            <span>{percent.toFixed(1)}%</span>
                          </div>

                          <div className="h-2 overflow-hidden rounded-full bg-[#101925]">
                            <div
                              className={
                                percent>=100?'h-full bg-red-500':
                                percent>=config.alert_percentage
                                  ?'h-full bg-amber-500'
                                  :'h-full bg-sky-500'
                              }
                              style={{width:Math.min(100,percent)+'%'}}
                            />
                          </div>

                          {percent>=config.alert_percentage&&(
                            <p className="text-xs text-amber-300">
                              {percent>=100
                                ?'Limite local atingido.'
                                :'Consumo próximo do limite local.'}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </details>
            );
          })}
        </div>
      )}

      {!loading&&!failed&&(
        <DSButton
          type="button"
          disabled={saving}
          onClick={()=>void save()}
          className="rounded-lg bg-sky-500/15 px-4 py-2 text-sm font-medium text-sky-300 disabled:opacity-50"
        >
          {saving?'Salvando...':'Salvar configurações'}
        </DSButton>
      )}

      {feedback&&(
        <p role="status" className="break-words text-sm text-slate-300">
          {feedback}
        </p>
      )}

      <p className="text-xs leading-relaxed text-slate-400">
        Limites informativos do STUDIUM, sem bloqueio de requisições.
        Estimativas usam as tarifas salvas e o consumo observado no
        mês atual. Não incluem impostos, serviços adicionais ou
        consumo externo. Valores indisponíveis não são presumidos.
      </p>
    </section>
  );
}