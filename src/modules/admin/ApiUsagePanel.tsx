import { Button as DSButton, Select as DSSelect } from "../../components/ui/designSystem";
import { SectionTitle } from '../../components/ui/designSystem';
import { ApiConnectionPanel } from './ApiConnectionPanel';
import { ApiSettingsPanel } from './ApiSettingsPanel';
import { useCallback,useEffect,useState } from 'react';
import { supabase } from '../../services/supabaseClient';

type UsageRow={
  id:string;
  provider:string;
  model:string;
  operation:string;
  status:string;
  http_status:number|null;
  input_tokens:number|null;
  output_tokens:number|null;
  total_tokens:number|null;
  cached_input_tokens:number|null;
  reasoning_tokens:number|null;
  duration_ms:number|null;
  estimated_cost_usd:number|null;
  created_at:string;
};

const fmt=(n:number)=>n.toLocaleString('pt-BR');

function tokenSum(
  rows:UsageRow[],
  key:'input_tokens'|'output_tokens'|'total_tokens'|'cached_input_tokens'|'reasoning_tokens'
){
  const known=rows.filter(r=>r[key]!==null);

  if(!known.length)return 'Indisponível';

  const total=known.reduce((sum,r)=>sum+(r[key]??0),0);

  return fmt(total)+(known.length<rows.length?' (parcial)':'');
}

export function ApiUsagePanel(){
  const [rows,setRows]=useState<UsageRow[]>([]);
  const [period,setPeriod]=useState(1);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [partial,setPartial]=useState(false);

  const load=useCallback(async()=>{
    setLoading(true);
    setError('');
    setPartial(false);

    try{
      const {data:auth,error:authError}=
        await supabase.auth.getSession();

      if(authError)throw authError;

      const userId=auth.session?.user.id;

      if(!userId)throw new Error('Sessão indisponível.');

      const end=new Date();
      const start=new Date(end);
      start.setHours(0,0,0,0);
      start.setDate(start.getDate()-(period-1));

      const all:UsageRow[]=[];

      for(let offset=0;offset<20000;offset+=500){
        const result=await supabase
          .from('lex_api_usage')
          .select('*')
          .eq('user_id',userId)
          .gte('created_at',start.toISOString())
          .lte('created_at',end.toISOString())
          .order('created_at',{ascending:false})
          .order('id',{ascending:false})
          .range(offset,offset+499);

        if(result.error)throw result.error;

        const page=(result.data??[]) as UsageRow[];
        all.push(...page);

        if(page.length<500)break;

        if(offset+500>=20000)setPartial(true);
      }

      setRows(all);
    }catch{
      setRows([]);
      setError('Não foi possível carregar o consumo das APIs.');
    }finally{
      setLoading(false);
    }
  },[period]);

  useEffect(()=>{void load();},[load]);

  const groups=Array.from(new Set(
    rows.map(r=>r.provider+' | '+r.model+' | '+r.operation)
  ));

  const failures=rows.filter(r=>r.status==='error');

  return (
    <div className="w-full max-w-full min-w-0 space-y-5 p-2 sm:p-4 overflow-hidden">
      <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-3">
        <SectionTitle className="text-lg font-semibold text-white">
          Gerenciamento de APIs
        </SectionTitle>

        <div className="flex flex-wrap items-center gap-2">
          <DSSelect
            value={period}
            disabled={loading}
            onChange={e=>setPeriod(Number(e.target.value))}
            className="max-w-full rounded-lg bg-[#192330] px-3 py-2 text-slate-200"
          >
            <option value={1}>Hoje</option>
            <option value={7}>Últimos 7 dias</option>
            <option value={30}>Últimos 30 dias</option>
          </DSSelect>

          <DSButton
            type="button"
            disabled={loading}
            onClick={()=>void load()}
            className="rounded-lg bg-sky-500/15 px-4 py-2 text-sky-300 disabled:opacity-50"
          >
            Atualizar
          </DSButton>
        </div>
      </div>

      {loading && <p className="text-slate-400">Carregando consumo...</p>}
      {error && <p className="text-red-400">{error}</p>}

      {!loading&&!error&&(
        <>
          {partial&&(
            <p className="text-amber-300">
              Relatório parcial: limite de 20 mil registros.
            </p>
          )}

          <div className="grid w-full max-w-full min-w-0 grid-cols-1 lg:grid-cols-2 gap-3">
            {['gemini','groq'].map(provider=>{
              const items=rows.filter(r=>r.provider===provider);
              const errors=items.filter(r=>r.status==='error');
              const times=items.filter(r=>r.duration_ms!==null);

              return (
                <section
                  key={provider}
                  className="w-full max-w-full min-w-0 space-y-2 rounded-xl bg-[#192330] p-3 sm:p-4"
                >
                  <h3 className="text-lg font-semibold text-white">
                    {provider==='gemini'?'Gemini':'Groq'}
                  </h3>

                  <p className="text-sm text-slate-400">
                    {provider==='gemini'
                      ?'Provedor principal'
                      :'Provedor auxiliar'}
                  </p>

                  <p className="text-2xl font-semibold text-white">
                    {fmt(items.length)}
                  </p>

                  <p className="text-sm text-slate-400">
                    Requisições registradas
                  </p>

                  <dl className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-3 text-sm text-slate-200">
                    <dt>Tokens de entrada</dt>
                    <dd className="min-w-0 break-words text-right font-semibold">
                      {tokenSum(items,'input_tokens')}
                    </dd>

                    <dt>Tokens de saída</dt>
                    <dd className="min-w-0 break-words text-right font-semibold">
                      {tokenSum(items,'output_tokens')}
                    </dd>

                    <dt>Tokens totais</dt>
                    <dd className="min-w-0 break-words text-right font-semibold">
                      {tokenSum(items,'total_tokens')}
                    </dd>

                    <dt>Tokens de cache</dt>
                    <dd className="min-w-0 break-words text-right font-semibold">
                      {tokenSum(items,'cached_input_tokens')}
                    </dd>

                    <dt>Tokens de raciocínio</dt>
                    <dd className="min-w-0 break-words text-right font-semibold">
                      {tokenSum(items,'reasoning_tokens')}
                    </dd>

                    <dt>Sucesso HTTP</dt>
                    <dd className="min-w-0 break-words text-right">
                      {items.length
                        ?((items.length-errors.length)/items.length*100).toFixed(1)+'%'
                        :'Sem registros'}
                    </dd>

                    <dt>Erros 429</dt>
                    <dd className="min-w-0 break-words text-right">{errors.filter(r=>r.http_status===429).length}</dd>

                    <dt>Tempo médio até resposta HTTP</dt>
                    <dd className="min-w-0 break-words text-right">
                      {times.length
                        ?(times.reduce((n,r)=>n+(r.duration_ms??0),0)/times.length/1000).toFixed(2)+' s'
                        :'Indisponível'}
                    </dd>

                    <dt>Custo estimado</dt>
                    <dd className="min-w-0 break-words text-right">Ver orçamento abaixo</dd>
                  </dl>
                </section>
              );
            })}
          </div>

          <section className="min-w-0 space-y-3">
            <h3 className="font-semibold text-white">
              Consumo por funcionalidade e modelo
            </h3>

            {!groups.length&&(
              <p className="text-slate-400">
                Nenhuma requisição registrada neste período.
              </p>
            )}

            {groups.map(group=>{
              const items=rows.filter(r=>
                r.provider+' | '+r.model+' | '+r.operation===group
              );

              return (
                <div
                  key={group}
                  className="min-w-0 space-y-2 rounded-lg bg-[#192330] p-3"
                >
                  <p className="break-words text-sm font-medium text-white">
                    {group}
                  </p>

                  <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-300">
                    <span>Requisições: {fmt(items.length)}</span>
                    <span>Tokens: {tokenSum(items,'total_tokens')}</span>
                    <span>Falhas: {items.filter(r=>r.status==='error').length}</span>
                  </div>
                </div>
              );
            })}
          </section>

          <section className="min-w-0 space-y-3">
            <h3 className="font-semibold text-white">
              Falhas recentes
            </h3>

            {!failures.length&&(
              <p className="text-slate-400">
                Nenhuma falha HTTP registrada.
              </p>
            )}

            {failures.slice(0,20).map(row=>(
              <div
                key={row.id}
                className="flex min-w-0 flex-wrap gap-x-4 gap-y-2 rounded-lg bg-[#192330] p-3 text-sm"
              >
                <span className="text-red-300">
                  {row.http_status??'Falha de rede'}
                </span>

                <span className="break-words text-slate-200">
                  {row.provider} - {row.operation}
                </span>

                <span className="text-slate-400">
                  {new Date(row.created_at).toLocaleString('pt-BR')}
                </span>
              </div>
            ))}
          </section>

          <ApiConnectionPanel />
          <ApiSettingsPanel />
<p className="break-words text-xs leading-relaxed text-slate-400">
            Consumo observado pelo STUDIUM. Não representa o
            faturamento oficial dos provedores. Metadados ausentes
            não são contabilizados como zero.
          </p>
        </>
      )}
    </div>
  );
}