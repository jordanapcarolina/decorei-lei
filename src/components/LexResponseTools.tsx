import { useEffect,useRef,useState } from 'react';
import {exportLexDocx} from '../services/lexDocxExport';
import { Download,Volume2,Square,Printer } from 'lucide-react';

let activeSpeech:SpeechSynthesisUtterance|null=null;
let resetActiveSpeech:(()=>void)|null=null;

function plainText(content:string){
  return content
    .replace(/!\[([^\]]*)\]\([^)]+\)/g,'$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
    .replace(/^#{1,6}\s+/gm,'')
    .replace(/[*_`~]/g,'')
    .trim();
}

function downloadResponse(
  content:string,
  extension:'txt'|'md'
){
  const body=extension==='txt'
    ?plainText(content)
    :content;

  const blob=new Blob(
    ['\uFEFF',body],
    {type:'text/plain;charset=utf-8'}
  );

  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');

  link.href=url;
  link.download=
    'LEX_STUDIUM_'+
    new Date().toISOString().replace(/[:.]/g,'-')+
    '.'+extension;

  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(
    ()=>URL.revokeObjectURL(url),1000
  );
}

function printResponse(content:string){
  const popup=window.open(
    '',
    '_blank',
    'width=900,height=750'
  );

  if(!popup){
    throw new Error(
      'Permita a abertura da janela de impressão.'
    );
  }

  popup.opener=null;

  const doc=popup.document;
  doc.title='LEX STUDIUM - Documento';

  const style=doc.createElement('style');

  style.textContent=`
    @page{size:A4;margin:20mm}
    body{
      font-family:Arial,sans-serif;
      color:#172033;
      margin:24px;
      line-height:1.6;
    }
    header{
      border-bottom:1px solid #ccc;
      padding-bottom:12px;
      margin-bottom:24px;
    }
    h1{font-size:20px;margin:0}
    small{color:#666}
    article{
      white-space:pre-wrap;
      overflow-wrap:anywhere;
      font-size:12pt;
    }
    @media print{body{margin:0}}
  `;

  doc.head.appendChild(style);

  const header=doc.createElement('header');
  const title=doc.createElement('h1');
  title.textContent='LEX STUDIUM';

  const date=doc.createElement('small');
  date.textContent=
    new Date().toLocaleString('pt-BR');

  header.append(title,date);

  const article=doc.createElement('article');
  article.textContent=plainText(content);

  doc.body.append(header,article);

  popup.focus();
  popup.print();
}

export function LexResponseTools({
  content
}:{content:string}){
  const ownedSpeech=useRef<SpeechSynthesisUtterance|null>(null);
  const [speaking,setSpeaking]=useState(false);
  const [paused,setPaused]=useState(false);
  const [voiceMenu,setVoiceMenu]=useState(false);
  const [voices,setVoices]=useState<SpeechSynthesisVoice[]>([]);
  const [voiceId,setVoiceId]=useState(()=>localStorage.getItem('lex_voice_uri')||'');
  const [rate,setRate]=useState(()=>Math.min(1.5,Math.max(0.75,Number(localStorage.getItem('lex_voice_rate'))||1)));
  useEffect(()=>{const s=window.speechSynthesis;if(!s)return;const refresh=()=>setVoices(s.getVoices().filter(v=>v.lang.toLowerCase().startsWith('pt')));refresh();s.addEventListener('voiceschanged',refresh);return()=>s.removeEventListener('voiceschanged',refresh);},[]);
  const [menu,setMenu]=useState(false);
  const [error,setError]=useState('');

  const speechAvailable=
    typeof window!=='undefined'&&
    'speechSynthesis' in window;

  useEffect(()=>{
    return ()=>{
      if(ownedSpeech.current && activeSpeech===ownedSpeech.current){
        window.speechSynthesis?.cancel();
        activeSpeech=null;
        resetActiveSpeech=null;
      }
    };
  },[content]);

  function speak(){
    if(!speechAvailable)return;

    setError('');

    if(ownedSpeech.current && activeSpeech===ownedSpeech.current){
      window.speechSynthesis.cancel();
      activeSpeech=null;
      resetActiveSpeech?.();
      resetActiveSpeech=null;
      setSpeaking(false);
      setPaused(false);
      return;
    }

    resetActiveSpeech?.();
    resetActiveSpeech=null;
    activeSpeech=null;
    window.speechSynthesis.cancel();

    const utterance=new SpeechSynthesisUtterance(
      plainText(content)
    );

    utterance.lang='pt-BR';
    utterance.rate=rate;
    setPaused(false);

    const voices=window.speechSynthesis.getVoices();

    const portuguese=voices.find(
      voice=>voice.voiceURI===voiceId
    );

    const preferred=portuguese||voices.find(v=>v.lang.toLowerCase()==='pt-br'&&/natural|online/i.test(v.name))||voices.find(v=>v.lang.toLowerCase()==='pt-br');
    if(preferred)utterance.voice=preferred;

    utterance.onend=()=>{
      if(activeSpeech!==utterance)return;
      activeSpeech=null;
      resetActiveSpeech?.();
      resetActiveSpeech=null;
    };

    utterance.onerror=event=>{
      if(activeSpeech!==utterance)return;
      activeSpeech=null;
      resetActiveSpeech?.();
      resetActiveSpeech=null;

      if(
        event.error!=='canceled'&&
        event.error!=='interrupted'
      ){
        setError('Leitura indisponível no navegador.');
      }
    };

    ownedSpeech.current=utterance;
    resetActiveSpeech=()=>{setSpeaking(false);setPaused(false);ownedSpeech.current=null;};
    activeSpeech=utterance;
    setSpeaking(true);

    window.speechSynthesis.speak(utterance);
  }

  return (
    <div className="relative flex flex-wrap items-center gap-2">
      {speechAvailable&&<button type="button" className="lex-copy" onClick={()=>setVoiceMenu(v=>!v)} title="Configurar voz">Voz</button>}
      {speechAvailable&&speaking&&<button type="button" className="lex-copy" onClick={()=>{if(paused)window.speechSynthesis.resume();else window.speechSynthesis.pause();setPaused(!paused);}}>{paused?'Continuar':'Pausar'}</button>}
      {voiceMenu&&<div className="flex flex-wrap gap-2 text-xs"><select aria-label="Voz" className="max-w-48 rounded bg-slate-800 p-1" value={voiceId} onChange={e=>{setVoiceId(e.target.value);localStorage.setItem('lex_voice_uri',e.target.value);}}><option value="">Automática</option>{voices.map(v=><option key={v.voiceURI} value={v.voiceURI}>{v.name}</option>)}</select><select aria-label="Velocidade" className="rounded bg-slate-800 p-1" value={rate} onChange={e=>{setRate(Number(e.target.value));localStorage.setItem('lex_voice_rate',e.target.value);}}>{[0.75,1,1.25,1.5].map(v=><option key={v} value={v}>{v}x</option>)}</select></div>}
      {speechAvailable&&(
        <button
          type="button"
          className="lex-copy"
          title={speaking?'Parar leitura':'Ler resposta'}
          aria-label={speaking?'Parar leitura':'Ler resposta'}
          onClick={speak}
        >
          {speaking?<Square size={16}/>:<Volume2 size={16}/>}
        </button>
      )}

      <button
        type="button"
        className="lex-copy"
        title="Exportar resposta"
        aria-label="Exportar resposta"
        aria-expanded={menu}
        onClick={()=>setMenu(old=>!old)}
      >
        <Download size={16}/>
      </button>

      {menu&&(
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            className="rounded-lg bg-slate-700/50 px-3 py-2 hover:bg-slate-600"
            onClick={()=>{
              downloadResponse(content,'txt');
              setMenu(false);
            }}
          >
            TXT
          </button>

          <button
            type="button"
            className="rounded-lg bg-slate-700/50 px-3 py-2 hover:bg-slate-600"
            onClick={()=>{
              downloadResponse(content,'md');
              setMenu(false);
            }}
          >
            Markdown
          </button>
          <button type="button" className="rounded-lg bg-slate-700/50 px-3 py-2" onClick={()=>{try{exportLexDocx(plainText(content));setMenu(false)}catch(e){setError(String(e))}}}>DOCX</button>

          <button
            type="button"
            className="flex items-center gap-1 rounded-lg bg-slate-700/50 px-3 py-2 hover:bg-slate-600"
            onClick={()=>{
              try{
                printResponse(content);
                setMenu(false);
              }catch(e){
                setError(
                  e instanceof Error?e.message:'Falha na impressão.'
                );
              }
            }}
          >
            <Printer size={14}/>
            PDF / Imprimir
          </button>
        </div>
      )}

      {error&&(
        <span role="alert" className="text-xs text-rose-300">
          {error}
        </span>
      )}
    </div>
  );
}