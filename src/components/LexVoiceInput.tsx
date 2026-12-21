import { useEffect,useRef,useState } from 'react';
import { Mic } from 'lucide-react';

type RecognitionResult={
  isFinal:boolean;
  0:{transcript:string};
};

type RecognitionEvent={
  resultIndex:number;
  results:ArrayLike<RecognitionResult>;
};

type Recognition={
  lang:string;
  continuous:boolean;
  interimResults:boolean;
  onresult:((event:RecognitionEvent)=>void)|null;
  onerror:((event:{error:string})=>void)|null;
  onend:(()=>void)|null;
  start:()=>void;
  stop:()=>void;
  abort:()=>void;
};

type RecognitionWindow=Window&{
  SpeechRecognition?:new()=>Recognition;
  webkitSpeechRecognition?:new()=>Recognition;
};

export function LexVoiceInput({disabled,onText}:{disabled:boolean;onText:(text:string)=>void}){
 const [phase,setPhase]=useState<'idle'|'recording'|'processing'>('idle');
 const [seconds,setSeconds]=useState(0);
 const [error,setError]=useState('');
 const recognition=useRef<Recognition|null>(null);
 const callback=useRef(onText);
 const parts=useRef('');
 useEffect(()=>{callback.current=onText;},[onText]);
 useEffect(()=>()=>{const r=recognition.current;recognition.current=null;if(r){r.onend=null;r.onresult=null;r.onerror=null;r.abort();}},[]);
 useEffect(()=>{if(disabled&&recognition.current){const r=recognition.current;recognition.current=null;r.abort();setPhase('idle');}},[disabled]);
 useEffect(()=>{if(phase!=='recording')return;const start=Date.now();const t=window.setInterval(()=>setSeconds(Math.floor((Date.now()-start)/1000)),250);return()=>window.clearInterval(t);},[phase]);
 useEffect(()=>{if(phase!=='processing')return;const timer=window.setTimeout(()=>{const r=recognition.current;recognition.current=null;parts.current='';try{r?.abort();}catch{}setPhase('idle');setError('Tempo limite de transcrição. Tente novamente.');},15000);return()=>window.clearTimeout(timer);},[phase]);
 function cancel(){const r=recognition.current;recognition.current=null;parts.current='';r?.abort();setPhase('idle');}
 function start(){
  if(disabled||recognition.current)return;
  setError('');setSeconds(0);parts.current='';
  const browser=window as RecognitionWindow;const C=browser.SpeechRecognition||browser.webkitSpeechRecognition;
  if(!C){setError('Ditado indisponível neste navegador.');return;}
  try{const r=new C();recognition.current=r;r.lang='pt-BR';r.continuous=true;r.interimResults=false;
   r.onresult=e=>{if(recognition.current!==r)return;for(let i=e.resultIndex;i<e.results.length;i++){if(e.results[i].isFinal)parts.current+=' '+e.results[i][0].transcript;}};
   r.onerror=e=>{if(recognition.current!==r)return;recognition.current=null;setPhase('idle');setError(e.error==='not-allowed'?'Permita o acesso ao microfone.':'Não foi possível concluir o ditado.');};
   r.onend=()=>{if(recognition.current!==r)return;recognition.current=null;setPhase('idle');const text=parts.current.trim();if(text)callback.current(text);else setError('Nenhuma fala reconhecida.');};
   r.start();setPhase('recording');
  }catch{recognition.current=null;setPhase('idle');setError('Microfone indisponível.');}
 }
 return <div className="relative shrink-0 self-end">
 {phase==='idle'?<button type="button" disabled={disabled} title="Ditar mensagem pelo serviço de voz do navegador" aria-label="Ditar mensagem" onClick={start} className="rounded-lg p-2 text-slate-400 hover:text-sky-300 disabled:opacity-50"><Mic size={20}/></button>:
 <div className="absolute bottom-full right-0 z-30 mb-2 w-56 rounded-xl bg-slate-800 p-3 text-sm text-white shadow-xl" role="status">
 <div className="mb-2 flex items-center gap-2"><span className="h-2 w-2 animate-pulse rounded-full bg-rose-400"/>{phase==='recording'?`Gravando ${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`:'Transcrevendo...'}</div>
 <div className="flex gap-2"><button type="button" onClick={cancel} className="rounded bg-slate-700 px-2 py-1">Cancelar</button><button type="button" disabled={phase==='processing'} onClick={()=>{setPhase('processing');try{recognition.current?.stop();}catch{cancel();setError('Não foi possível finalizar o ditado.');}}} className="rounded bg-sky-600 px-2 py-1">Concluir</button></div></div>}
 {error&&<span role="alert" className="absolute bottom-full right-0 z-20 mb-2 w-48 rounded-lg bg-slate-800 p-2 text-xs text-rose-300">{error}</span>}
 </div>;
}
