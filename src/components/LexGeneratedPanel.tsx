import { uiConfirm } from './ui/dialogs';
import {useState,useRef,useEffect} from 'react';
import {generateLexQuestions,type LexGeneratedQuestion,type LexVisualInput} from '../services/lexStudiumService';
import {validateGeneratedQuestion} from '../services/lexGeneratedValidationService';
import {proposeLexAction,confirmAndExecuteLexAction,cancelLexAction} from '../services/lexActionService';
import type {Question,QuestionProgress} from '../types';
export type GeneratedDraft=LexGeneratedQuestion & {approved?:boolean};
type Props={userId:string; instruction:string; context:string; visuals:LexVisualInput[]; request:number; questions:Question[]; progressMap:Record<string,QuestionProgress>; isAdmin:boolean; onImport:(rows:GeneratedDraft[])=>void; onSession:(rows:Question[],mode:'study'|'review'|'simulado')=>void};
export function LexGeneratedPanel(p:Props){
 const [rows,setRows]=useState<GeneratedDraft[]>([]),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[origin,setOrigin]=useState('all'),[subject,setSubject]=useState(''),[count,setCount]=useState(10),[mode,setMode]=useState<'study'|'review'|'simulado'>('study');
 const lock=useRef(false);
 const seenRequest=useRef(p.request);
 const [opened,setOpened]=useState(false);
 useEffect(()=>{if(p.request!==seenRequest.current){seenRequest.current=p.request;setOpened(true);void generate()}},[p.request]);
 const button='rounded-lg bg-sky-900/60 px-3 py-2 text-sm disabled:opacity-50';
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setMsg('');try{await fn()}catch(e){setMsg(String((e as {message?:string})?.message??e))}finally{lock.current=false;setBusy(false)}}
 function edit(id:string,changes:Partial<GeneratedDraft>){setRows(old=>old.map(q=>q.id===id?{...q,...changes,approved:false}:q))}
 async function generate(){await run(async()=>{
 if(!p.instruction.trim())throw new Error('Escreva o pedido de geração no campo da LEX.');
 const n=Number(p.instruction.match(/\b(\d+)\s+quest(?:ões|oes|ão|ao)/i)?.[1]??count);
 const a=await proposeLexAction(p.userId,'generate_questions',{instruction:p.instruction,count:n});
 if(!await uiConfirm('Gerar '+n+' questões? O pedido e o contexto serão enviados à IA'+(p.visuals.length?' Gemini, incluindo anexos visuais':'')+'.')){await cancelLexAction(p.userId,a.id);return}
 const done=await confirmAndExecuteLexAction(p.userId,a.id,{generate_questions:async()=>{
 const result=await generateLexQuestions({instruction:p.instruction,count:n,context:p.context,visuals:p.visuals},(x,y)=>setMsg(x+'/'+y+' geradas'));
 setRows(result.questions);setMsg(result.warnings.join(' ')||'Revise os gabaritos antes de importar.');return {batchId:result.batchId,generated:result.generated,complete:result.complete};}});
 if(done.status==='failed')setMsg(String(done.result?.message??'Falha na geração.'));
 })}
 async function validate(list:GeneratedDraft[]){await run(async()=>{for(const q of list){try{const r=await validateGeneratedQuestion(q);setRows(old=>old.map(x=>x.id===q.id?{...x,approved:r.confirmed,explanation:r.confirmed?r.explanation:x.explanation}:x));setMsg(r.confirmed?'Gabarito confirmado por nova análise.':'Divergência: revise o gabarito.')}catch(e){setMsg(String(e))}}})}
 async function session(){await run(async()=>{
 const selected=p.questions.filter(q=>(origin==='all'||(q.question_origin??'unknown')===origin)&&(!subject||q.subject===subject)&&(mode!=='review'||(p.progressMap[String(q.id)]?.lapses??0)>0)).slice(0,count);
 if(!selected.length)throw new Error('Nenhuma questão disponível com estes filtros.');
 const type=mode==='study'?'prepare_study_session':mode==='review'?'prepare_review_session':'prepare_simulation';
 const a=await proposeLexAction(p.userId,type,{ids:selected.map(q=>q.id),mode});
 if(!await uiConfirm('Preparar sessão com '+selected.length+' questões?')){await cancelLexAction(p.userId,a.id);return}
 await confirmAndExecuteLexAction(p.userId,a.id,{[type]:async()=>{p.onSession(selected,mode);return {prepared:selected.length}}});
 })}
 return <details open={opened} onToggle={e=>setOpened(e.currentTarget.open)} className="mb-2 text-sm text-slate-200"><summary className="cursor-pointer text-sky-300">Questões e sessões inteligentes</summary><div className="space-y-3 py-3">
 <p className="text-xs">Escreva o pedido no campo da LEX (ex.: gerar 10 questões de Direito Penal). Anexos textuais e dificuldades podem compor o contexto. PDFs e imagens são enviados ao Gemini para geração.</p>
 <div className="flex flex-wrap gap-2"><input aria-label="Quantidade" type="number" min={1} max={100} value={count} disabled={busy} onChange={e=>setCount(Math.max(1,Math.min(100,Number(e.target.value)||1)))} className="w-20 bg-slate-800 rounded p-2"/><button className={button} disabled={busy} onClick={()=>void generate()}>Gerar questões do pedido</button><button className={button} disabled={busy||!rows.length} onClick={()=>void validate(rows)}>Validar lote</button></div>
 {rows.map((q,i)=><div key={q.id} className="space-y-2 border-t border-slate-700 pt-2"><p>Questão {i+1} · Gerada no app · {q.approved?'Validada por IA':'Pendente'}</p><textarea className="w-full bg-slate-800 p-2" disabled={busy} value={q.statement} onChange={e=>edit(q.id,{statement:e.target.value})}/>{q.options.map((o,j)=><label key={j} className="flex items-center gap-2 min-w-0"><span className="shrink-0 font-semibold text-sky-300">{String.fromCharCode(65+j)})</span><input aria-label={"Alternativa "+String.fromCharCode(65+j)} className="w-full bg-slate-800 p-2" disabled={busy} value={o} onChange={e=>edit(q.id,{options:q.options.map((v,k)=>k===j?e.target.value:v)})}/></label>)}<input className="w-full bg-slate-800 p-2" aria-label="Matéria" disabled={busy} value={q.subject} onChange={e=>edit(q.id,{subject:e.target.value})}/><select className="bg-slate-800 p-2" disabled={busy} value={q.suggestedCorrectIndex} onChange={e=>edit(q.id,{suggestedCorrectIndex:Number(e.target.value)})}>{q.options.map((_,j)=><option key={j} value={j}>{String.fromCharCode(65+j)}</option>)}</select><button className={button} disabled={busy} onClick={()=>void validate([q])}>Validar</button>{p.isAdmin&&<button className={button} disabled={busy||!q.approved} onClick={()=>p.onImport([q])}>Revisar no Admin</button>}</div>)}
 {p.isAdmin&&rows.some(q=>q.approved)&&<button className={button} disabled={busy} onClick={()=>p.onImport(rows.filter(q=>q.approved))}>Enviar validadas ao Admin</button>}
 <div className="flex flex-wrap gap-2"><select className="bg-slate-800 p-2" value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="study">Estudar</option><option value="review">Revisar erros</option><option value="simulado">Simulado</option></select><select className="bg-slate-800 p-2" value={origin} onChange={e=>setOrigin(e.target.value)}><option value="all">Todas as origens</option><option value="ai_generated">Geradas no app</option><option value="official">Oficiais</option><option value="unknown">Não verificadas</option></select><select className="bg-slate-800 p-2" value={subject} onChange={e=>setSubject(e.target.value)}><option value="">Todas as matérias</option>{[...new Set(p.questions.map(q=>q.subject))].sort().map(s=><option key={s}>{s}</option>)}</select><button className={button} disabled={busy} onClick={()=>void session()}>Preparar sessão</button></div><p role="status">{msg}</p></div></details>
}
