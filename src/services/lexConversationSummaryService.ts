import { supabase } from './supabaseClient';
import { summarizeLexConversation } from './lexStudiumService';
type SummaryRow={summary:string;covered_until:string;covered_message_id:string;covered_messages:number;revision:number};
type MessageRow={id:string;role:string;content:string;created_at:string};
const sensitive=/senha|password|api.?key|token|cpf|telefone|diagnostico|medicamento|saude|sexual|religiao|politic|cartao|conta bancaria|\d{8,}|@/;
export async function refreshConversationSummary(userId:string,conversationId:string,isActive:()=>boolean){
 const existing=await supabase.from('lex_conversation_summaries').select('summary,covered_until,covered_message_id,covered_messages,revision').eq('user_id',userId).eq('conversation_id',conversationId).maybeSingle();
 if(existing.error)throw existing.error;
 const previous=existing.data as SummaryRow|null;
 const fallback={summary:previous?.summary??'',coveredMessages:previous?.covered_messages??0,updated:false,pending:false};
 const recent=await supabase.from('lex_messages').select('id,created_at').eq('user_id',userId).eq('conversation_id',conversationId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(31);
 if(recent.error)throw recent.error;
 if((recent.data??[]).length<31)return fallback;
 const cutoff=recent.data![30];
 let query=supabase.from('lex_messages').select('id,role,content,created_at').eq('user_id',userId).eq('conversation_id',conversationId).or(`created_at.lt.${cutoff.created_at},and(created_at.eq.${cutoff.created_at},id.lte.${cutoff.id})`);
 if(previous)query=query.or(`created_at.gt.${previous.covered_until},and(created_at.eq.${previous.covered_until},id.gt.${previous.covered_message_id})`);
 const result=await query.order('created_at',{ascending:true}).order('id',{ascending:true}).limit(41);
 if(result.error)throw result.error;
 const rows=(result.data??[]) as MessageRow[];
 if(rows.length<20)return fallback;
 const batch:MessageRow[]=[];
 const eligible:MessageRow[]=[];
 let chars=0;
 for(const row of rows.slice(0,40)){
  const allowed=!sensitive.test(row.content.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase());
  const cost=allowed?JSON.stringify(row).length:0;
  if(chars+cost>24000)break;
  batch.push(row);
  if(allowed){eligible.push(row);chars+=cost;}
 }
 if(!batch.length||!isActive())return {...fallback,pending:true};
 let summary=previous?.summary??'';
 if(eligible.length){try{summary=await summarizeLexConversation(summary,eligible);}catch{return {...fallback,pending:true};}}
 if(!isActive())return fallback;
 const last=batch[batch.length-1];
 const payload={user_id:userId,conversation_id:conversationId,summary,covered_until:last.created_at,covered_message_id:last.id,covered_messages:(previous?.covered_messages??0)+batch.length,revision:(previous?.revision??0)+1,provider:eligible.length?'gemini':null,updated_at:new Date().toISOString()};
 if(previous){
  const saved=await supabase.from('lex_conversation_summaries').update(payload).eq('user_id',userId).eq('conversation_id',conversationId).eq('revision',previous.revision).select('conversation_id').maybeSingle();
  if(saved.error)throw saved.error;
  if(!saved.data)return {...fallback,pending:true};
 }else{
  const saved=await supabase.from('lex_conversation_summaries').insert(payload);
  if(saved.error){if(saved.error.code==='23505')return {...fallback,pending:true};throw saved.error;}
 }
 return {summary,coveredMessages:payload.covered_messages,updated:true,pending:rows.length>batch.length};
}