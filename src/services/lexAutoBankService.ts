import {supabase} from './supabaseClient';
import {generateLexQuestions,analyzeQuestionWithLex,type LexVisualInput} from './lexStudiumService';
import {proposeLexAction,confirmAndExecuteLexAction} from './lexActionService';
import type {LawArticleItem} from '../types';
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export async function autoBank(p:{userId:string;instruction:string;count:number;context:string;visuals:LexVisualInput[];laws:LawArticleItem[];onProgress:(s:string)=>void;isActive:()=>boolean}){
 const a=await proposeLexAction(p.userId,'generate_questions',{count:p.count,instruction:p.instruction});
 let saved=0,pending=0,duplicates=0,failed=0,generated=0;
 const result=await confirmAndExecuteLexAction(p.userId,a.id,{generate_questions:async()=>{
 const batch=await generateLexQuestions({instruction:p.instruction,count:p.count,context:p.context,visuals:p.visuals},(x,y)=>p.onProgress(`Gerando ${x}/${y}`),p.isActive);
 generated=batch.generated;
 const subjects=await supabase.from('subjects').select('id,name');if(subjects.error)throw subjects.error;
 for(const q of batch.questions){
 if(!p.isActive())break;
 p.onProgress(`Verificando ${saved+pending+duplicates+failed+1}/${generated}`);
 try{
 const subject=subjects.data?.find(s=>norm(s.name)===norm(q.subject));if(!subject){failed++;continue;}
 const duplicate=await supabase.from('questions').select('id,statement,options').eq('subject_id',subject.id).eq('statement',q.statement).limit(100);if(duplicate.error)throw duplicate.error;
 if(duplicate.data?.some(r=>JSON.stringify(r.options)===JSON.stringify(q.options))){duplicates++;continue;}
 const source=p.laws.find(l=>l.is_revoked!==true&&l.is_verified===true&&Boolean(l.official_source&&l.texto_artigo)&&norm(l.titulo_lei)===norm(q.legislation)&&norm(l.numero_artigo)===norm(q.article));
 let confirmed=false, explanation=q.explanation;
 if(source){try{const {analysis}=await analyzeQuestionWithLex({statement:q.statement,options:q.options,subject:q.subject,verifiedSource:source.texto_artigo});confirmed=analysis.isConfirmed===true&&analysis.confidence==='alta'&&analysis.correctLetter===String.fromCharCode(65+q.suggestedCorrectIndex)&&Boolean(analysis.legalBasis?.trim());if(confirmed)explanation=analysis.generalExplanation+'\n'+analysis.legalBasis;}catch{confirmed=false;}}
 const audit=await proposeLexAction(p.userId,'import_generated_questions',{batchId:q.generation_batch_id,generatedId:q.id});
 let inserted=false;
 try{await confirmAndExecuteLexAction(p.userId,audit.id,{import_generated_questions:async()=>{
 const r=await supabase.from('questions').insert({id:q.id,subject_id:subject.id,subject:subject.name,statement:q.statement,full_text:q.statement,options:q.options,correct_answer:confirmed?String.fromCharCode(65+q.suggestedCorrectIndex):null,legislation:q.legislation,article:q.article,topic:q.topic,explanation:confirmed?explanation:'',type:'multiple_choice',legislation_date:'',active:true,question_origin:'ai_generated',reference_board:q.referenceBoard||null,generated_at:q.generated_at,generation_batch_id:q.generation_batch_id,payload:{options:q.options,correctIndex:confirmed?q.suggestedCorrectIndex:-1,answerConfirmed:confirmed,answerSource:confirmed?'ai':'pending',answerReason:confirmed?'Análise independente com fonte local verificada.':'Fonte local não localizada ou análise inconclusiva.',lexAnalysis:{version:1,status:'pending'}}}).select('id').single();if(r.error||!r.data)throw new Error(r.error?.message||'Cadastro não confirmado');inserted=true;return {questionId:r.data.id,confirmed};}});}catch{ /* não repetir cadastro confirmado */ }
 if(inserted){if(confirmed)saved++;else pending++;}else failed++;
 }catch{failed++;}
 }
 return {generated,saved,pending,duplicates,failed};}});
 return `**Geração concluída**\n\nSolicitadas: ${p.count} · Geradas: ${generated}\n\nDisponíveis para estudo: ${saved} · Pendentes no banco: ${pending} · Duplicadas exatas: ${duplicates} · Falhas: ${failed}\n\n${result.status==='executed'?'':'A operação não foi concluída integralmente. Confira a auditoria. '}Nenhum gabarito exibido. A validação por IA não garante correção jurídica.`;
}
