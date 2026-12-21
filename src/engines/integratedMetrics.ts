import type { AttemptLogItem, Question, QuestionProgress } from '../types';
export function integratedMetrics(questions: Question[], progress: Record<string, QuestionProgress>, attempts: AttemptLogItem[]) {
 const day=(v: string|number)=>{const d=new Date(v);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(d):'';};
 const now=Date.now(), today=day(now), recent=day(now-6*86400000), prior=day(now-13*86400000);
 const ids=new Set(questions.map(q=>q.id)); const seen=new Set(attempts.map(a=>a.question_id));
 for(const q of questions) if((progress[q.id]?.attempts??0)>0) seen.add(q.id);
 const rate=(a:AttemptLogItem[])=>a.length?Math.round(100*a.filter(x=>x.is_correct).length/a.length):null;
 const times=attempts.map(a=>a.response_seconds).filter(n=>Number.isFinite(n)&&n>0).sort((a,b)=>a-b);
 const sum=times.reduce((a,b)=>a+b,0), mid=Math.floor(times.length/2);
 const current=attempts.filter(a=>day(a.created_at)>=recent&&day(a.created_at)<=today), previous=attempts.filter(a=>day(a.created_at)>=prior&&day(a.created_at)<recent);
 const days=new Set(current.map(a=>day(a.created_at))).size;
 const groups=new Map<string,{bank:number;seen:number;total:number;correct:number}>();
 const get=(k:string)=>{let g=groups.get(k);if(!g){g={bank:0,seen:0,total:0,correct:0};groups.set(k,g);}return g;};
 const byId=new Map(questions.map(q=>[q.id,q])); const keys=(q:Question)=>[q.subject||'Sem matéria',(q.subject||'Sem matéria')+' / '+(q.topic||'Sem tópico')];
 for(const q of questions) for(const k of keys(q)){const g=get(k);g.bank++;g.seen+=Number(seen.has(q.id));}
 for(const a of attempts){const q=byId.get(a.question_id);if(q)for(const k of keys(q)){const g=get(k);g.total++;g.correct+=Number(a.is_correct);}}
 const rows=[...groups].map(([label,g])=>{const accuracy=g.total?Math.round(100*g.correct/g.total):null;return {label,...g,accuracy,coverage:g.bank?Math.round(100*g.seen/g.bank):null,domain:g.total<5?'Amostra insuficiente':(accuracy??0)>=80?'Alto':(accuracy??0)>=60?'Intermediário':'Inicial'};});
 const priorities=rows.filter(r=>!r.label.includes(' / ')&&r.total>=5).sort((a,b)=>(a.accuracy??100)-(b.accuracy??100)||b.total-a.total).slice(0,5);
 const scheduled=questions.filter(q=>(progress[q.id]?.attempts??0)>0&&(progress[q.id]?.next_review??0)>0);
 return {accuracy:rate(attempts),distinct:[...seen].filter(id=>ids.has(id)).length,bank:ids.size,days,currentRate:rate(current),previousRate:rate(previous),currentCount:current.length,previousCount:previous.length,mean:times.length?Math.round(sum/times.length):null,median:times.length?Math.round(times.length%2?times[mid]:(times[mid-1]+times[mid])/2):null,timed:times.length,responseSeconds:sum,scheduled:scheduled.length,interval7:scheduled.filter(q=>progress[q.id].interval_days>=7).length,rows,priorities};
}
