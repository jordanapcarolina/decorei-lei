import { clockTotals, type ClockSpan } from '../../services/clockTotals';
import { StandardMain, LexMain } from '../ui/designSystem';
import { useState, useRef, useEffect } from 'react';
import type { ReactNode, TouchEvent } from 'react';
import {
  Home, Sparkles, BookOpen, RotateCcw,
  ClipboardList, NotebookPen, Scale,
  BarChart3, Settings, PanelLeft, X
} from 'lucide-react';

// DECOREI_LAYOUT_FINAL_V1

export type AppRouteKey =
  | 'home' | 'lex' | 'study' | 'review'
  | 'laws' | 'simulados' | 'errors' | 'stats' | 'admin' | 'edital' | 'gamification';

const GROUPS = [
  {
    title: 'VISÃO GERAL',
    items: [
      {key:'home',label:'Início',icon:Home},
      {key:'lex',label:'LEX STUDIUM',icon:Sparkles},
    ]
  },
  {
    title: 'PREPARAÇÃO',
    items: [
      {key:'edital',label:'Edital Verticalizado',icon:ClipboardList},
      {key:'study',label:'Estudar',icon:BookOpen},
      {key:'review',label:'Revisão',icon:RotateCcw},
      {key:'simulados',label:'Simulados',icon:ClipboardList},
    ]
  },
  {
    title: 'MATERIAL DE ESTUDO',
    items: [
      {key:'laws',label:'Lei seca',icon:Scale},
      {key:'errors',label:'Cadernos de estudos',icon:NotebookPen},
    ]
  },
  {
    title: 'ACOMPANHAMENTO',
    items: [
      {key:'stats',label:'Estatísticas',icon:BarChart3},
      {key:'gamification',label:'Gamificação',icon:Sparkles},
    ]
  },
] as const;

interface MainLayoutProps {
  activeRoute: AppRouteKey;
  timerUserId: string;
  onSelectRoute: (route: AppRouteKey) => void;
  title?: string;
  subtitle?: string;
  userSlot?: ReactNode;
  children: ReactNode;
}

export function MainLayout({
  activeRoute,
  timerUserId,
  onSelectRoute,
  title='STUDIUM',
  userSlot,
  children
}: MainLayoutProps) {
  const [collapsed,setCollapsed]=useState(false);
  const [mobileOpen,setMobileOpen]=useState(false);
  // LEX_MOB11_GESTURES
  const touchStart = useRef<{
    x:number;
    y:number;
  } | null>(null);

  function handleTouchStart(
    event:TouchEvent<HTMLDivElement>
  ){
    touchStart.current=null;

    if(!window.matchMedia('(max-width:767px)').matches)
      return;

    if(event.touches.length!==1)return;

    const touch=event.touches[0];

    if(!mobileOpen && (touch.clientX<12 || touch.clientX>42))
      return;

    touchStart.current={
      x:touch.clientX,
      y:touch.clientY
    };
  }

  function handleTouchEnd(
    event:TouchEvent<HTMLDivElement>
  ){
    const start=touchStart.current;
    touchStart.current=null;

    if(!start || event.changedTouches.length!==1)
      return;

    const touch=event.changedTouches[0];
    const dx=touch.clientX-start.x;
    const dy=touch.clientY-start.y;

    if(Math.abs(dx)<65 ||
       Math.abs(dx)<Math.abs(dy)*1.5)
      return;

    if(!mobileOpen && dx>0)setMobileOpen(true);
    if(mobileOpen && dx<0)setMobileOpen(false);
  }


  function navigate(route:AppRouteKey){
    onSelectRoute(route);
    setMobileOpen(false);
  }

  function navItem(
    key:AppRouteKey,
    label:string,
    Icon:typeof Home
  ){
    return (
      <button
        key={key}
        type="button"
        title={label}
        aria-label={label}
        aria-current={activeRoute===key?'page':undefined}
        className={'dl-nav-item '+(activeRoute===key?'dl-active':'')}
        onClick={()=>navigate(key)}
      >
        <Icon size={19} strokeWidth={1.7}/>
        <span className="dl-nav-label">{label}</span>
      </button>
    );
  }

  return (
    <div
      className={'dl-shell '+(activeRoute==='lex'?'dl-shell-lex':'')}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={()=>{touchStart.current=null;}}
    >
      <button
        type="button"
        className="dl-mobile-trigger"
        aria-label="Abrir menu principal"
        aria-expanded={mobileOpen}
        onClick={()=>setMobileOpen(true)}
      >
        <span className="dl-gesture-grip" aria-hidden="true"/>
      </button>

      {mobileOpen&&(
        <button
          type="button"
          className="dl-mobile-overlay"
          aria-label="Fechar menu principal"
          onClick={()=>setMobileOpen(false)}
        />
      )}

      <aside
        aria-label="Menu lateral principal"
        className={
          'dl-sidebar '+
          (collapsed?'dl-collapsed ':'')+
          (mobileOpen?'dl-mobile-open':'')
        }
      >
        <div className="dl-brand-row">
          <button
            type="button"
            className="dl-brand-name" title="Voltar ao inicio" aria-label="STUDIUM - Inicio"
            onClick={()=>navigate('home')}
          >
            {title}
          </button>

          <button
            type="button"
            className="dl-collapse-button"
            aria-label="Alternar menu principal"
            aria-expanded={!collapsed}
            title={collapsed?'Expandir menu':'Recolher menu'}
            onClick={()=>setCollapsed(v=>!v)}
          >
            <PanelLeft size={19}/>
          </button>

          <button
            type="button"
            className="dl-mobile-close"
            aria-label="Fechar menu principal"
            onClick={()=>setMobileOpen(false)}
          >
            <X size={20}/>
          </button>
        </div>

        <nav className="dl-navigation" aria-label="Abas do sistema">
          {GROUPS.map(group=>(
            <div className="dl-nav-group" key={group.title}>
              <div className="dl-group-title">{group.title}</div>
              {group.items.map(item=>
                navItem(item.key,item.label,item.icon)
              )}
            </div>
          ))}
        </nav>

        <div className="dl-sidebar-footer">
          {navItem('admin','Administração',Settings)}
          {userSlot&&(
            <div className="dl-account-slot">
              {userSlot}
            </div>
          )}
        </div>
      </aside>

      <div className="dl-content" data-route={activeRoute}>
        <StudyClock key={timerUserId} userId={timerUserId} route={activeRoute}/>
        {activeRoute==='lex' ? (
          <LexMain className="dl-lex-main">
            {children}
          </LexMain>
        ) : (
          <StandardMain className="flex-1 w-full max-w-6xl mx-auto px-3 md:px-6 py-6">
            {children}
          </StandardMain>
        )}
      </div>
    </div>
  );
}

type ClockEntry = { id: string; date: string; subject: string; topic: string; activity: string; seconds: number; spans?: ClockSpan[]; adjusted?: boolean };
const clockDate = () => new Intl.DateTimeFormat('en-CA', {timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const clockFormat = (n:number) => [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,'0')).join(':');
function StudyClock({userId,route}:{userId:string;route:AppRouteKey}) {
  const key = 'decorei:general-clock:v1:'+userId;
  const [entries,setEntries] = useState<ClockEntry[]>(()=>{try {const x=JSON.parse(localStorage.getItem(key)||'[]'); return Array.isArray(x)?x.filter((e:ClockEntry)=>e && typeof e.id==='string' && Number.isFinite(e.seconds) && e.seconds>=0):[];}catch{return [];}});
  const [open,setOpen]=useState(false);
  const [running,setRunning]=useState(false);
  const [subject,setSubject]=useState('');
  const [topic,setTopic]=useState('');
  const [activity,setActivity]=useState('Teoria');
  const [error,setError]=useState('');
  const [selected,setSelected]=useState('');
  const [minutes,setMinutes]=useState('');
  const lastInput=useRef(Date.now());
  const current=useRef('');
  const blocked = ['study','review','simulados'].includes(route) || ['Questões','Revisão','Simulado'].includes(activity);
  const today=clockDate();
  const daily=entries.filter(e=>e.date===today);
  const totals=clockTotals(daily);
  const total=totals.measured+totals.separate;
  useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(entries));window.dispatchEvent(new Event('decorei:clock-updated'));}catch{setError('Falha ao salvar o tempo neste dispositivo.');setRunning(false);}},[entries,key]);
  useEffect(()=>{const touch=()=>{lastInput.current=Date.now();}; const pause=()=>{if(document.hidden)setRunning(false);}; const blur=()=>setRunning(false); window.addEventListener('pointerdown',touch);window.addEventListener('keydown',touch);window.addEventListener('blur',blur);document.addEventListener('visibilitychange',pause);return()=>{window.removeEventListener('pointerdown',touch);window.removeEventListener('keydown',touch);window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',pause);};},[]);
  useEffect(()=>{setRunning(false);current.current=''; const map:Partial<Record<AppRouteKey,string>>={lex:'Teoria pelo LEX',study:'Questões',review:'Revisão',simulados:'Simulado',laws:'Lei seca',errors:'Cadernos e flashcards'};if(map[route])setActivity(map[route]!);},[route]);
  useEffect(()=>{if(!running||blocked)return;const timer=window.setInterval(()=>{if(document.hidden||!document.hasFocus()||Date.now()-lastInput.current>300000){setRunning(false);return;} if(clockDate()!==today){setRunning(false);current.current='';return;} const id=current.current; const end=Date.now(); setEntries(prev=>prev.map(e=>{if(e.id!==id)return e; if(!e.spans||e.adjusted)return {...e,seconds:e.seconds+1}; const spans=[...e.spans]; const last=spans[spans.length-1]; const start=Math.max(end-1000,last?.[1]??0); if(end-start<1000)return e; if(last&&last[1]===start)spans[spans.length-1]=[last[0],end];else spans.push([start,end]); return {...e,seconds:e.seconds+1,spans};}));},1000);return()=>window.clearInterval(timer);},[running,blocked,today]);
  function start(){if(blocked){setError('Use o cronômetro próprio das questões, revisões ou simulados.');return;}if(!subject.trim()){setError('Informe a matéria.');return;}setError('');lastInput.current=Date.now();if(!current.current){const id=crypto.randomUUID();current.current=id;setEntries(prev=>[...prev,{id,date:clockDate(),subject:subject.trim(),topic:topic.trim(),activity,seconds:0,spans:[]}]);}setRunning(true);}
  function change(){setRunning(false);current.current='';}
  return <div style={{position:'relative',display:'flex',justifyContent:'flex-end',padding:'4px 12px',flexShrink:0}}>
    <button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)} style={{fontVariantNumeric:'tabular-nums',fontSize:12,padding:'4px 8px',border:'1px solid currentColor',borderRadius:6}}>◷ {clockFormat(total)} {running?'•':''}</button>
    {open&&<section aria-label="Sessão geral de estudos" style={{position:'absolute',top:'100%',right:8,zIndex:40,width:'min(340px, calc(100vw - 24px))',maxHeight:'70vh',overflowY:'auto',background:'var(--ds-surface, Canvas)',color:'var(--ds-text, CanvasText)',border:'1px solid currentColor',borderRadius:10,padding:12,boxShadow:'0 8px 24px #0002',display:'grid',gap:8}}>
      <strong>Sessão geral de estudos</strong><div style={{textAlign:'center',fontSize:28,fontVariantNumeric:'tabular-nums'}}>{clockFormat(total)}</div>
      <label>Matéria<input style={{display:'block',width:'100%'}} value={subject} onChange={e=>{change();setSubject(e.target.value);}}/></label>
      <label>Tópico<input style={{display:'block',width:'100%'}} value={topic} onChange={e=>{change();setTopic(e.target.value);}}/></label>
      <label>Atividade<select style={{display:'block',width:'100%'}} value={activity} onChange={e=>{change();setActivity(e.target.value);}}>{['Teoria','Teoria pelo LEX','Questões','Revisão','Simulado','Lei seca','Cadernos e flashcards','Flashcards','Estudo externo'].map(x=><option key={x}>{x}</option>)}</select></label>
      <div style={{display:'flex',gap:12}}><button type="button" disabled={blocked&&!running} onClick={()=>running?setRunning(false):start()}>{running?'Pausar':'Iniciar / continuar'}</button><button type="button" onClick={change}>Finalizar</button></div>
      {Array.from(new Set(daily.map(e=>e.activity))).map(x=>{const n=daily.filter(e=>e.activity===x).reduce((a,e)=>a+e.seconds,0);return <div key={x}><small>{x} — {clockFormat(n)}</small><progress style={{width:'100%'}} value={n} max={Math.max(1,total)}/></div>;})}
      <label>Corrigir registro<select style={{display:'block',width:'100%'}} value={selected} onChange={e=>{setSelected(e.target.value);setMinutes(String(Math.round((entries.find(x=>x.id===e.target.value)?.seconds||0)/60)));}}><option value="">Selecionar</option>{daily.map(e=><option key={e.id} value={e.id}>{e.subject} — {e.activity} — {clockFormat(e.seconds)}</option>)}</select></label>
      <div style={{display:'flex',gap:8}}><input aria-label="Minutos corrigidos" type="number" min="0" max="1440" value={minutes} onChange={e=>setMinutes(e.target.value)} style={{width:90}}/><button type="button" disabled={!selected||running||minutes.trim()===''||!Number.isFinite(Number(minutes))||Number(minutes)<0||Number(minutes)>1440} onClick={()=>setEntries(prev=>prev.map(e=>e.id===selected?{...e,seconds:Math.round(Number(minutes)*60),adjusted:true}:e))}>Salvar minutos</button></div>
      <small>Tempo local neste dispositivo. Pausa ao trocar de módulo, perder foco ou após 5 minutos sem interação. Questões, revisões e simulados usam seus próprios cronômetros. Tempo medido sem sobreposição: {clockFormat(totals.measured)}. Histórico e ajustes sem intervalo verificável: {clockFormat(totals.separate)}. O total do cabeçalho inclui ambos.</small>{error&&<small role="alert">{error}</small>}
    </section>}
  </div>;
}
