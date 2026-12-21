import { uiConfirm, uiPrompt, uiAlert } from '../components/ui/dialogs';
import {
  loadGamification,
  loadSubjectEvolution,
  loadXpHistory
} from './gamificationService';


// EXP_UI_REPORT_DIALOG_V1

type ExportModule = {
  id: string;
  name: string;
};

type ExportSelection = {
  selected: string[];
  detail: boolean;
  answers: boolean;
  comments: boolean;
};

const exportModules: ExportModule[] = [
  {id:'1',name:'Histórico LEX'},
  {id:'2',name:'Histórico de simulados'},
  {id:'3',name:'Desempenho e tentativas'},
  {id:'4',name:'Editais e planejamento'},
  {id:'5',name:'Banco de questões'},
  {id:'6',name:'Progresso de aprendizagem'},
  {id:'7',name:'Biblioteca legislativa'},
  {id:'8',name:'Agenda de revisão'},
  {id:'9',name:'Flashcards e cadernos'},
  {id:'10',name:'Reportes administrativos'},
  {id:'11',name:'Gamificação e evolução'}
];

function showExportDialog(
  title: string,
  modules: ExportModule[] = [],
  options: {
    detail?: boolean;
    defaultDetail?: boolean;
    answers?: boolean;
    comments?: boolean;
  } = {}
): Promise<ExportSelection | null> {

  return new Promise(resolve=>{

    const previousFocus = document.activeElement;

    const dialog = document.createElement('dialog');

    dialog.style.cssText = `
      position:fixed;
      inset:0;
      margin:auto;
      width:min(540px,calc(100vw - 28px));
      max-height:85vh;
      overflow:auto;
      padding:0;
      border:1px solid #334155;
      border-radius:14px;
      background:#101b2e;
      color:#e2e8f0;
      box-shadow:0 24px 80px #0009;
      font:14px system-ui,sans-serif;
      z-index:99999;
    `;

    const style = document.createElement('style');

    style.textContent = `
      .exp-dialog::backdrop {
        background:rgba(0,0,0,.65);
        backdrop-filter:blur(3px);
      }

      .exp-dialog button {
        cursor:pointer;
        border-radius:7px;
        border:1px solid #475569;
        background:#172338;
        color:#e2e8f0;
        padding:7px 12px;
        font-size:12px;
      }

      .exp-dialog button:hover {
        background:#24344c;
      }

      .exp-dialog button:disabled {
        opacity:.4;
        cursor:not-allowed;
      }

      .exp-dialog input {
        accent-color:#38bdf8;
      }

      .exp-dialog label {
        cursor:pointer;
        display:flex;
        align-items:center;
        gap:10px;
        padding:7px 0;
        font-size:13px;
      }

      .exp-dialog .exp-generate {
        background:#164e63;
        border-color:#0e7490;
      }
    `;

    dialog.className = 'exp-dialog';

    document.head.append(style);

    const body = document.createElement('div');

    body.style.padding = '20px';

    dialog.append(body);

    const heading = document.createElement('h2');

    heading.textContent = title;
    heading.style.cssText =
      'font-size:17px;font-weight:600;margin:0 0 12px';

    body.append(heading);

    const makeButton = (
      text:string,
      action:()=>void,
      parent:HTMLElement
    )=>{

      const button = document.createElement('button');

      button.type = 'button';
      button.textContent = text;
      button.onclick = action;

      parent.append(button);

      return button;
    };

    const makeCheck = (
      text:string,
      checked:boolean,
      parent:HTMLElement
    )=>{

      const label = document.createElement('label');
      const input = document.createElement('input');

      input.type = 'checkbox';
      input.checked = checked;

      label.append(
        input,
        document.createTextNode(text)
      );

      parent.append(label);

      return input;
    };

    const checks = new Map<string,HTMLInputElement>();

    const controls = document.createElement('div');

    controls.style.cssText =
      'display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px';

    if(modules.length){

      body.append(controls);

      makeButton('Selecionar todos',()=>{
        checks.forEach(input=>input.checked=true);
        update();
      },controls);

      makeButton('Limpar seleção',()=>{
        checks.forEach(input=>input.checked=false);
        update();
      },controls);

      const list = document.createElement('div');

      list.style.cssText =
        'border:1px solid #334155;border-radius:8px;padding:8px 12px;max-height:34vh;overflow:auto';

      body.append(list);

      for(const module of modules){

        const input = makeCheck(
          module.name,
          true,
          list
        );

        checks.set(module.id,input);

        input.onchange = ()=>update();
      }
    }

    const settings = document.createElement('div');

    settings.style.cssText =
      'margin-top:16px;border-top:1px solid #334155;padding-top:12px';

    body.append(settings);

    const detail = options.detail
      ? makeCheck('Relatório detalhado',options.defaultDetail ?? false,settings)
      : null;

    const answers = options.answers
      ? makeCheck('Incluir respostas e gabaritos',false,settings)
      : null;

    const comments = options.comments
      ? makeCheck('Incluir comentários e fundamentações',false,settings)
      : null;

    const footer = document.createElement('div');

    footer.style.cssText =
      'display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:18px';

    body.append(footer);

    const counter = document.createElement('span');

    counter.style.cssText =
      'font-size:11px;color:#94a3b8;margin-right:auto';

    footer.append(counter);

    let finished = false;

    function finish(value:ExportSelection|null){

      if(finished) return;

      finished = true;

      dialog.close();
      dialog.remove();
      style.remove();

      if(previousFocus instanceof HTMLElement){
        previousFocus.focus();
      }

      resolve(value);
    }

    makeButton('Cancelar',()=>finish(null),footer);

    const generate = makeButton('Gerar PDF',()=>{

      finish({
        selected:Array.from(checks.entries())
          .filter(([,input])=>input.checked)
          .map(([id])=>id),
        detail:detail?.checked ?? false,
        answers:answers?.checked ?? false,
        comments:comments?.checked ?? false
      });

    },footer);

    generate.className = 'exp-generate';

    function update(){

      const count = Array.from(checks.values())
        .filter(input=>input.checked).length;

      counter.textContent = modules.length
        ? count+' módulo(s)'
        : '';

      generate.disabled =
        modules.length>0 && count===0;

      if(answers && detail){

        answers.disabled = !detail.checked;

        if(answers.disabled){
          answers.checked=false;
        }
      }

      if(comments && answers){

        comments.disabled = !answers.checked;

        if(comments.disabled){
          comments.checked=false;
        }
      }
    }

    if(detail) detail.onchange=update;
    if(answers) answers.onchange=update;

    dialog.addEventListener('cancel',event=>{
      event.preventDefault();
      finish(null);
    });

    document.body.append(dialog);

    update();

    dialog.showModal();
  });
}

import { isReviewDue } from '../engines/reviewSchedule';
import type { Question } from '../types';
import { getQuestionAssetUrl } from './questionAssetsService';
function openReport(title:string){const w=window.open('','_blank');if(!w)throw new Error('Permita pop-ups para exportar.');w.opener=null;const d=w.document;d.title=title;const style=d.createElement('style');style.textContent=`@page{size:A4;margin:18mm 18mm 22mm;@bottom-center{content:"Página " counter(page) " de " counter(pages);font-size:10px;color:#555}}body{font:14px Arial;color:#111;background:white;margin:24px;overflow-wrap:anywhere}h1,h2,h3{break-after:avoid}section{margin:12px 0}img{max-width:100%;max-height:200mm;object-fit:contain}figure{break-inside:avoid;margin:8px 0}thead{display:table-header-group}tr{break-inside:avoid}h4{break-after:avoid} @media print{body{margin:0}}table{border-collapse:collapse;width:100%}td,th{border:1px solid #bbb;padding:5px}p{white-space:pre-wrap} @media print{button{display:none}}`;d.head.append(style);const button=d.createElement('button');button.textContent='Imprimir / Salvar como PDF';button.onclick=()=>w.print();d.body.append(button);const add=(text:string,tag='p',parent:HTMLElement=d.body)=>{const e=d.createElement(tag);e.textContent=text;parent.append(e);return e;};add(title,'h1');add(new Date().toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}));return {w,d,add};}
export async function printVisible(route:string){const source=document.getElementById('exp01-content');if(!source)throw new Error('Módulo indisponível');const selection=await showExportDialog('Exportar página atual',[],{detail:true});if(!selection)return;const detail=selection.detail;const {d,add}=openReport('Decorei Lei — '+route);add('Recorte da tela atual; não inclui registros não carregados.');if(!detail){add(source.innerText);return;}const walk=(node:Element,parent:HTMLElement)=>{if(!(node instanceof HTMLElement)||node.hidden||getComputedStyle(node).display==='none'||getComputedStyle(node).visibility==='hidden'||['BUTTON','INPUT','TEXTAREA','SELECT','SCRIPT','STYLE','IFRAME'].includes(node.tagName))return;if(node instanceof HTMLImageElement){const url=node.currentSrc||node.src;if(/^(https?:|blob:|data:image\/)/i.test(url)){const img=d.createElement('img');img.src=url;img.alt=node.alt;parent.append(img);}return;}const tag=['H1','H2','H3','P','TABLE','THEAD','TBODY','TR','TD','TH','UL','OL','LI','PRE','STRONG','EM'].includes(node.tagName)?node.tagName.toLowerCase():'div';const el=d.createElement(tag);parent.append(el);for(const child of node.childNodes){if(child.nodeType===Node.TEXT_NODE)el.append(d.createTextNode(child.textContent??''));else if(child instanceof Element)walk(child,el);}};walk(source,d.body);}

/* EXP03_VISUAL_V1 */

async function appendQuestionVisuals(
  question: Question,
  parent: HTMLElement,
  placement: 'support' | 'prompt' | 'option',
  optionIndex?: number
) {
  const assets = [...(question.payload.visualAssets ?? [])]
    .filter(asset => {
      if (placement === 'option') {
        return asset.placement === 'option' &&
          asset.optionIndex === optionIndex;
      }

      if (placement === 'support') {
        return /support/i.test(String(asset.placement));
      }

      return asset.placement !== 'option' &&
        !/support/i.test(String(asset.placement));
    })
    .sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));

  const d = parent.ownerDocument;

  for (const asset of assets) {
    const figure = d.createElement('figure');
    figure.style.margin = '8px 0';
    figure.style.breakInside = 'avoid';

    try {
      if (!asset.storagePath) {
        throw new Error('Arquivo indisponivel');
      }

      const img = d.createElement('img');

      img.alt = asset.altText ?? 'Elemento visual';
      const url = await getQuestionAssetUrl(asset.storagePath);
      img.style.maxWidth = '100%';
      img.style.height = 'auto';
      img.style.display = 'block';
      img.style.margin = 'auto';

      img.onerror = () => {
        img.replaceWith(
          d.createTextNode(
            'Elemento visual indisponível: ' + img.alt
          )
        );
      };

      img.src = url;
      figure.append(img);

    } catch {
      figure.textContent =
        'Elemento visual indisponível: ' +
        (asset.altText ?? asset.id);
    }

    parent.append(figure);
  }
}

export async function printQuestions(
  questions: Question[],
  useCurrentSelection = false
) {
  let rows = [...questions];

  if (!useCurrentSelection) {
    const filters = [
      ['Matéria', 'subject'],
      ['Tópico', 'topic'],
      ['Subtópico', 'subtopic'],
      ['Legislação', 'legislation'],
      ['Artigo', 'article'],
      ['Banca', 'banca'],
      ['Ano', 'year']
    ] as const;

    for (const [label, key] of filters) {
      const value = await uiPrompt(label + ' (vazio = todos)', '');

      if (value === null) return;

      const normalized = value.trim().toLocaleLowerCase('pt-BR');

      if (!normalized) continue;

      rows = rows.filter(q => {
        const data = q as unknown as Record<string, unknown>;

        const field = key === 'banca'
          ? data.banca || data.exam_board
          : data[key];

        return String(field ?? '')
          .toLocaleLowerCase('pt-BR')
          .includes(normalized);
      });
    }
  }

  if (!rows.length) {
    await uiAlert('Nenhuma questão encontrada.');
    return;
  }

  const selection = await showExportDialog(
    'Exportar '+rows.length+' questões',
    [],
    {detail:true,defaultDetail:true,answers:true,comments:true}
  );

  if(!selection) return;

  const answers = selection.answers;
  const comments = answers && selection.comments;

  const {d, add} = openReport(
    'Banco de questões — ' + rows.length
  );

  const button = d.querySelector('button');

  if (button) button.disabled = true;

  add(
    useCurrentSelection
      ? 'Questões da seleção atual.'
      : 'Questões selecionadas pelos filtros de exportação.'
  );

  try {
    const counts = new Map<string, number>();
    for (const q of rows) {
      const label = `${q.subject} — ${q.topic || 'Sem tópico'}`;
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    add('Resumo da seleção', 'h2');
    for (const [label, count] of counts) add(`${label}: ${count}`);
    if (!selection.detail) {
      add('Relatório resumido: enunciados, alternativas e imagens omitidos.');
      return;
    }
    add('Questões detalhadas', 'h2');
    for (const [i, q] of rows.entries()) {
      const section = d.createElement('section');

      d.body.append(section);

      add(
        `${i + 1}. ${q.subject} — ${q.topic ?? ''}`,
        'h2',
        section
      );

      add(
        [
          q.legislation,
          q.article,
          q.banca || q.exam_board
        ].filter(Boolean).join(' | '),
        'p',
        section
      );

      if (q.payload.supportText) {
        add(q.payload.supportText, 'p', section);
      }

      await appendQuestionVisuals(q, section, 'support');

      add(q.prompt, 'p', section);

      await appendQuestionVisuals(q, section, 'prompt');

      for (const [j, option] of
        (q.payload.options ?? []).entries()) {

        const optionBlock = d.createElement('div');

        optionBlock.style.breakInside = 'avoid';

        section.append(optionBlock);

        add(
          `${String.fromCharCode(65 + j)}) ${option}`,
          'p',
          optionBlock
        );

        await appendQuestionVisuals(
          q,
          optionBlock,
          'option',
          j
        );
      }
    }

    if (answers) {
      add('Gabarito', 'h2');

      rows.forEach((q, i) => {
        const index = q.payload.correctIndex;

        const answer =
          typeof index === 'number' &&
          Number.isInteger(index) &&
          index >= 0 &&
          index < (q.payload.options ?? []).length
            ? String.fromCharCode(65 + index)
            : 'Não disponível';

        add(`${i + 1}. ${answer}`);

        if (comments) {
          add(
            q.explanation ??
            q.payload.lexAnalysis?.generalExplanation ??
            'Comentário não disponível.'
          );
        }
      });
    }

    await Promise.allSettled(
      Array.from(d.images).map(img => img.decode())
    );

    add('Documento preparado para impressão.');

  } catch (error) {
    add('Exportação incompleta: ' + String(error));
  } finally {
    if (button) button.disabled = false;
  }
}
export async function printCards(title:string,rows:{page:string;front:string;back:string}[]){const selection=await showExportDialog('Exportar flashcards',[],{answers:true});if(!selection)return;const answers=selection.answers;const {add}=openReport('Flashcards — '+title);rows.forEach((r,i)=>{add(`${i+1}. ${r.page}`,'h2');add(r.front);if(answers)add(r.back);});}

import { supabase } from './supabaseClient';
// Read-only, explicit user scope, stable pagination by unique key.
async function archiveRows(table:string,columns:string,userId:string,key='id'){
 const rows:Record<string,unknown>[]=[];
 for(let offset=0;;offset+=500){
  const r=await supabase.from(table).select(columns).eq('user_id',userId).order(key,{ascending:true}).range(offset,offset+499);
  if(r.error)throw new Error(table+': '+r.error.message);
  const batch=(r.data??[]) as unknown as Record<string,unknown>[];rows.push(...batch);if(batch.length<500)return rows;
 }
}
export async function printArchive(userId:string,questions:Question[]){
 const selection = await showExportDialog(
   'Exportar históricos e relatórios',
   exportModules,
   {detail:true,answers:true}
 );

 if(!selection) return;

 const selected = new Set(selection.selected);
 const detail = selection.detail;
 const answers = detail && selection.answers;
 const {w,d,add}=openReport('Decorei Lei — Relatório consolidado');
 const button=d.querySelector('button');if(button)button.disabled=true;
 const auth=await supabase.auth.getUser();if(auth.error||auth.data.user?.id!==userId){w.close();throw new Error('Sessão alterada.');}
 const byId=new Map(questions.map(q=>[String(q.id),q]));
 const text=(v:unknown)=>v==null?'Não disponível':typeof v==='object'?JSON.stringify(v,null,2):String(v);
 const field=(label:string,v:unknown)=>add(label+': '+text(v));
 const run=async(label:string,fn:()=>Promise<void>)=>{add(label,'h2');try{await fn();}catch(e){sectionFailures.push(label);add('Falha de leitura — seção incompleta: '+String(e));}};
 // EXP04_CONSOLIDATED_REPORT_V1

 add('Identificação do relatório','h2');

 field(
   'Data de emissão',
   new Date().toLocaleString('pt-BR')
 );

 field(
   'Modalidade',
   detail ? 'Relatório detalhado' : 'Relatório resumido'
 );

 field(
   'Respostas e gabaritos',
   answers ? 'Incluídos' : 'Não incluídos'
 );

 add('Sumário','h2');

 const archiveSections = [
   {id:'1',name:'Histórico do tutor LEX'},
   {id:'2',name:'Histórico dos simulados'},
   {id:'3',name:'Desempenho e tentativas'},
   {id:'4',name:'Editais e planejamento'},
   {id:'5',name:'Banco de questões'},
   {id:'6',name:'Progresso de aprendizagem'},
   {id:'7',name:'Biblioteca legislativa'},
   {id:'8',name:'Agenda de revisão'},
   {id:'9',name:'Flashcards e cadernos'},
   {id:'10',name:'Reportes administrativos'},
  {id:'11',name:'Gamificação e evolução'}
 ];

 let sectionNumber = 0;
 const sectionFailures: string[] = [];

 for(const item of archiveSections){
   if(selected.has(item.id)){
     sectionNumber++;
     add(sectionNumber + '. ' + item.name);
   }
 }



 if(selected.has('1'))await run('Histórico LEX',async()=>{
  const [convs,msgs]=await Promise.all([archiveRows('lex_conversations','id,title,archived,created_at,updated_at',userId),archiveRows('lex_messages','id,conversation_id,role,content,created_at',userId)]);
  field('Conversas',convs.length);field('Mensagens',msgs.length);
  if(detail){const groups=new Map<string,Record<string,unknown>[]>();for(const m of msgs){const k=String(m.conversation_id);const list=groups.get(k)??[];list.push(m);groups.set(k,list);}for(const c of convs){add(text(c.title),'h3');field('Arquivada',c.archived);for(const m of (groups.get(String(c.id))??[]).sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)))){add(text(m.role)+' — '+text(m.created_at),'h4');add(text(m.content));}}}
 });
 // EXP04_HISTORY_REPORT_V1

 if(selected.has('2'))await run(
   'Histórico de simulados',
   async()=>{

    const rows = await archiveRows(
      'simulation_history',
      'session_id,edict_id,created_at,document',
      userId,
      'session_id'
    );

    field('Simulados registrados',rows.length);

    let totalQuestions = 0;
    let totalCorrect = 0;
    let totalWrong = 0;
    let totalBlank = 0;
    let totalSeconds = 0;

    for(const row of rows){

      const doc = row.document as Record<string,unknown>;
      const summary = doc.summary as
        Record<string,unknown> | undefined;

      totalQuestions += Number(summary?.total_questions ?? 0);
      totalCorrect += Number(summary?.correct_count ?? 0);
      totalWrong += Number(summary?.wrong_count ?? 0);
      totalBlank += Number(summary?.unanswered_count ?? 0);
      totalSeconds += Number(doc.elapsed_seconds ?? 0);
    }

    add('Resumo consolidado','h3');

    field('Questões realizadas',totalQuestions);
    field('Acertos',totalCorrect);
    field('Erros',totalWrong);
    field('Em branco',totalBlank);

    field(
      'Aproveitamento sobre o total',
      totalQuestions
        ? (100 * totalCorrect / totalQuestions).toFixed(2) + '%'
        : 'Não disponível'
    );

    field(
      'Tempo ativo acumulado em horas',
      (totalSeconds / 3600).toFixed(2)
    );

    for(const row of rows.sort(
      (a,b)=>String(a.created_at).localeCompare(
        String(b.created_at)
      )
    )){

      const doc = row.document as Record<string,unknown>;

      add(text(doc.title),'h3');

      field('Data',row.created_at);
      field('Resultado',doc.summary);
      field('Tempo ativo em segundos',doc.elapsed_seconds);

      if(!detail) continue;

      field('Identificador da sessão',row.session_id);
      field('Edital',row.edict_id);
      field('Versão do registro',doc.schema_version);
      field('Duração configurada',doc.duration_configured_minutes);
      field('Desempenho por matéria',doc.subject_results);
      field('Distribuição planejada',doc.allocation);

      const items = Array.isArray(doc.questions)
        ? doc.questions
        : [];

      for(const [position,item] of items.entries()){

        const snapshot =
          item.question_snapshot as Question | undefined;

        const historical = Boolean(
          snapshot?.payload &&
          typeof snapshot.prompt === 'string'
        );

        const q = historical
          ? snapshot
          : byId.get(String(item.question_id));

        const section = d.createElement('section');

        section.style.marginBottom = '20px';
        section.style.borderBottom = '1px solid #ddd';
        section.style.paddingBottom = '12px';

        d.body.append(section);

        add(
          `Questão ${position + 1} — ${text(item.subject)}`,
          'h4',
          section
        );

        add(
          historical
            ? 'Versão histórica preservada.'
            : 'Registro antigo: conteúdo da versão atual do banco.',
          'p',
          section
        );

        if(!q){

          add(
            'Conteúdo da questão indisponível: ' +
            text(item.question_id),
            'p',
            section
          );

          if(answers){
            add(
              'Resposta registrada: ' + text(item.choice),
              'p',
              section
            );

            add(
              'Resultado registrado: ' +
              (
                item.is_correct === true
                  ? 'Correta'
                  : item.is_correct === false
                    ? 'Incorreta'
                    : 'Em branco'
              ),
              'p',
              section
            );
          }

          continue;
        }

        add(
          [
            q.subject,
            q.topic,
            q.subtopic,
            q.legislation,
            q.article,
            q.banca || q.exam_board,
            q.payload.legalClassification?.examYear
          ].filter(Boolean).join(' | '),
          'p',
          section
        );

        if(q.payload.supportText){
          add(q.payload.supportText,'p',section);
        }

        await appendQuestionVisuals(
          q,section,'support'
        );

        add(q.prompt,'p',section);

        await appendQuestionVisuals(
          q,section,'prompt'
        );

        const options = q.type === 'true_false'
          ? ['Verdadeiro','Falso']
          : q.payload.options ?? [];

        for(const [index,option] of options.entries()){

          const optionBlock = d.createElement('div');

          optionBlock.style.breakInside = 'avoid';

          section.append(optionBlock);

          add(
            String.fromCharCode(65 + index) +
            ') ' + option,
            'p',
            optionBlock
          );

          await appendQuestionVisuals(
            q,optionBlock,'option',index
          );
        }

        if(answers){

          const correctIndex = q.payload.correctIndex;

          const validAnswer =
            q.payload.answerConfirmed === true &&
            typeof correctIndex === 'number' &&
            Number.isInteger(correctIndex) &&
            correctIndex >= 0 &&
            correctIndex < options.length;

          const correctLetter = validAnswer
            ? String.fromCharCode(65 + correctIndex)
            : 'Não disponível';

          const rawChoice = String(item.choice ?? '');

          const positional =
            /^option:(0|[1-9]\d*)$/.exec(rawChoice);

          let chosenIndex = -1;

          if(positional){

            chosenIndex = Number(positional[1]);

          }else{

            const matches = options
              .map((value,index)=>
                value === rawChoice ? index : -1
              )
              .filter(index=>index >= 0);

            if(matches.length === 1){
              chosenIndex = matches[0];
            }
          }

          const chosenLetter =
            chosenIndex >= 0 &&
            chosenIndex < options.length
              ? String.fromCharCode(65 + chosenIndex)
              : rawChoice || 'Em branco';

          add(
            'Resposta registrada: ' +
            (historical ? chosenLetter : rawChoice || 'Em branco'),
            'p',
            section
          );

          add(
            'Resultado registrado: ' +
            (
              item.is_correct === true
                ? 'Correta'
                : item.is_correct === false
                  ? 'Incorreta'
                  : 'Em branco'
            ),
            'p',
            section
          );

          add(
            (
              historical
                ? 'Gabarito histórico: '
                : 'Gabarito atual: '
            ) + correctLetter,
            'p',
            section
          );

          add(
            historical
              ? 'Fundamentação histórica'
              : 'Fundamentação atual',
            'h4',
            section
          );

          add(
            q.explanation ||
            q.payload.lexAnalysis?.generalExplanation ||
            'Fundamentação não disponível.',
            'p',
            section
          );
        }
      }
    }
 });

 if(selected.has('3'))await run(
   'Desempenho e evolução',
   async()=>{

    const rows = await archiveRows(
      'attempt_logs',
      'id,question_id,is_correct,created_at,response_seconds',
      userId
    );

    const percentage = (n:number,total:number) =>
      total > 0
        ? (100*n/total).toFixed(2)+'%'
        : 'Não disponível';

    const correct = rows.filter(
      r=>r.is_correct===true
    ).length;

    const wrong = rows.filter(
      r=>r.is_correct===false
    ).length;

    const evaluated = correct + wrong;

    const seconds = rows.reduce(
      (n,r)=>n+Math.max(
        0,Number(r.response_seconds)||0
      ),0
    );

    const timed = rows.filter(
      r=>Number(r.response_seconds)>0
    ).length;

    add('Indicadores gerais','h3');

    field('Tentativas registradas',rows.length);

    field(
      'Questões distintas',
      new Set(rows.map(r=>r.question_id)).size
    );

    field('Acertos',correct);
    field('Erros',wrong);
    field('Sem resultado definido',rows.length-evaluated);
    field('Aproveitamento',percentage(correct,evaluated));
    field('Horas acumuladas nas tentativas',(seconds/3600).toFixed(2));

    field(
      'Tempo médio das tentativas cronometradas',
      timed ? Math.round(seconds/timed)+' segundos' : 'Não disponível'
    );

    type Metrics = {
      total:number;
      correct:number;
      wrong:number;
      seconds:number;
    };

    const subjects = new Map<string,Metrics>();
    const topics = new Map<string,Metrics>();
    const months = new Map<string,Metrics>();

    const accumulate = (
      map:Map<string,Metrics>,
      key:string,
      row:Record<string,unknown>
    )=>{

      const item = map.get(key) ?? {
        total:0,
        correct:0,
        wrong:0,
        seconds:0
      };

      item.total++;
      item.correct += Number(row.is_correct===true);
      item.wrong += Number(row.is_correct===false);
      item.seconds += Math.max(
        0,Number(row.response_seconds)||0
      );

      map.set(key,item);
    };

    for(const row of rows){

      const q = byId.get(String(row.question_id));

      const subject =
        q?.subject || 'Sem classificação atual';

      const topic =
        q?.topic ||
        q?.payload.legalClassification?.topic ||
        'Sem assunto identificado';

      const date = new Date(String(row.created_at));

      const month = Number.isNaN(date.getTime())
        ? 'Data indisponível'
        : date.toISOString().slice(0,7);

      accumulate(subjects,subject,row);
      accumulate(topics,subject+' — '+topic,row);
      accumulate(months,month,row);
    }

    const renderMetrics = (
      title:string,
      entries:[string,Metrics][]
    )=>{

      add(title,'h3');

      const table = d.createElement('table');

      table.style.width='100%';
      table.style.borderCollapse='collapse';
      table.style.marginBottom='16px';

      const head = table.createTHead();
      const header = head.insertRow();

      for(const label of [
        'Classificação',
        'Tentativas',
        'Acertos',
        'Erros',
        'Aproveitamento'
      ]){

        const th = d.createElement('th');

        th.textContent=label;
        th.style.border='1px solid #bbb';
        th.style.padding='6px';
        th.style.background='#eee';
        th.style.textAlign='left';

        header.append(th);
      }

      const body = table.createTBody();

      for(const [name,m] of entries){

        const tr = body.insertRow();

        tr.style.breakInside='avoid';

        for(const value of [
          name,
          m.total,
          m.correct,
          m.wrong,
          percentage(m.correct,m.correct+m.wrong)
        ]){

          const cell = tr.insertCell();

          cell.textContent=String(value);
          cell.style.border='1px solid #bbb';
          cell.style.padding='6px';
        }
      }

      d.body.append(table);
    };

    const subjectEntries = Array.from(subjects.entries());

    renderMetrics(
      'Desempenho por matéria',
      subjectEntries.sort((a,b)=>
        a[0].localeCompare(b[0])
      )
    );

    renderMetrics(
      'Evolução mensal',
      Array.from(months.entries()).sort(
        (a,b)=>a[0].localeCompare(b[0])
      )
    );

    add('Prioridades de revisão','h3');

    const priorities = subjectEntries
      .filter(([,m])=>m.wrong>0)
      .sort((a,b)=>{

        const ar = a[1].wrong /
          Math.max(1,a[1].correct+a[1].wrong);

        const br = b[1].wrong /
          Math.max(1,b[1].correct+b[1].wrong);

        return br-ar || b[1].wrong-a[1].wrong;
      });

    if(!priorities.length){
      add('Nenhuma prioridade identificada pelos erros registrados.');
    }

    for(const [name,m] of priorities){

      field(
        name,
        m.wrong+' erro(s) — '+percentage(
          m.wrong,m.correct+m.wrong
        )+' de erros'
      );
    }

    add(
      'As prioridades consideram os resultados registrados. '+
      'A classificação por matéria e assunto utiliza o banco atual.'
    );

    if(detail){

      renderMetrics(
        'Desempenho por assunto',
        Array.from(topics.entries()).sort(
          (a,b)=>a[0].localeCompare(b[0])
        )
      );

      add('Registro individual das tentativas','h3');

      for(const [index,row] of rows.entries()){

        const q = byId.get(String(row.question_id));

        add(
          'Tentativa '+(index+1),
          'h4'
        );

        field('Data',row.created_at);
        field('Questão',row.question_id);
        field('Matéria atual',q?.subject);
        field('Assunto atual',q?.topic);

        field(
          'Resultado',
          row.is_correct===true
            ? 'Correta'
            : row.is_correct===false
              ? 'Incorreta'
              : 'Não disponível'
        );

        field(
          'Tempo em segundos',
          row.response_seconds
        );

        if(q){
          add(q.prompt);
        }
      }
    }
 });

 if(selected.has('4'))await run('Edital e planejamento',async()=>{
  const [edicts,topics,activities,settings,progress,links]=await Promise.all([archiveRows('study_edicts','id,title,exam_date,original_filename,original_text,institution,exam_board,position_name,publication_date,source_url,metadata',userId),archiveRows('study_edict_topics','id,edict_id,title,subject_name,confirmed,position,parent_id,metadata,node_type,original_excerpt,source_page,legislation,article_reference,origin,weight',userId),archiveRows('edict_planning_activity','id,edict_id,topic_id,activity_date,activity_type,planned_minutes,completed_minutes,status,origin,metadata,source_key',userId),
archiveRows('edict_planning_settings','*',userId,'edict_id'),
archiveRows('study_edict_progress','*',userId,'topic_id'),
archiveRows('study_edict_question_links','id,topic_id,question_id,confirmed',userId)]);for(const e of edicts){add(text(e.title),'h3');field('Prova',e.exam_date);
field('Instituição',e.institution);
field('Banca',e.exam_board);
field('Cargo',e.position_name);
field('Publicação',e.publication_date);
field('Arquivo original',e.original_filename);
field('Fonte',e.source_url);
if(detail){
  add('Texto original do edital','h4');
  add(text(e.original_text));
}const t=topics.filter(x=>x.edict_id===e.id);const a=activities.filter(x=>x.edict_id===e.id);field('Tópicos',t.length);field('Atividades',a.length);

// EXP04_PLANNING_EXPORT_V1
const topicIds = new Set(t.map(x => String(x.id)));

const edictSettings = settings.filter(
  x => String(x.edict_id) === String(e.id)
);

const edictProgress = progress.filter(
  x => topicIds.has(String(x.topic_id))
);

const edictLinks = links.filter(
  x => topicIds.has(String(x.topic_id))
);

const studiedIds = new Set(
  edictProgress
    .filter(x => x.status === 'studied')
    .map(x => String(x.topic_id))
);

const studiedCount = studiedIds.size;

const plannedMinutes = a.reduce(
  (n,x) => n + Number(x.planned_minutes ?? 0), 0
);

const completedMinutes = a.reduce(
  (n,x) => n + Number(x.completed_minutes ?? 0), 0
);

const confirmedLinks = edictLinks.filter(
  x => x.confirmed === true
);

field('Tópicos estudados', studiedCount);

field('Progresso dos tópicos',
  t.length
    ? (studiedCount / t.length * 100).toFixed(1) + '%'
    : '0%'
);

field('Minutos planejados', plannedMinutes);

field('Horas planejadas',
  (plannedMinutes / 60).toFixed(2)
);

field('Horas concluídas',
  (completedMinutes / 60).toFixed(2)
);

field('Execução do planejamento',
  plannedMinutes > 0
    ? (completedMinutes / plannedMinutes * 100).toFixed(1) + '%'
    : 'Sem tempo planejado'
);

field('Vínculos confirmados', confirmedLinks.length);

field('Questões distintas vinculadas',
  new Set(confirmedLinks.map(x => String(x.question_id))).size
);

add('Pesos das matérias','h4');

for (const config of edictSettings) {
  field('Pesos',config.subject_weights);
  field('Fontes dos pesos',config.weight_sources);
}

if (!edictSettings.length) {
  add('Nenhuma configuração de planejamento encontrada.');
}

if (detail) {

  add('Calendário sincronizado e histórico de retificações','h4');
  for(const table of ['edict_calendar_state','edict_revision_history','edict_confirmed_data']){
    try {
      const result = await supabase.from(table).select('*').eq('user_id',userId).eq('edict_id',String(e.id)).limit(1000);
      if(result.error) throw result.error;
      field(table,result.data);
      if(result.data?.length===1000) add('Limite de 1000 registros atingido; seção possivelmente incompleta.');
    } catch(err){sectionFailures.push(table);add('Dados indisponíveis: '+table+' — '+String(err));}
  }
  add('Configurações completas do planejamento','h4');

  for (const config of edictSettings) {
    field('Configuração',config);
  }

  add('Progresso individual dos tópicos','h4');

  for (const topic of t) {

    add(text(topic.title),'h4');

    field('Matéria',topic.subject_name);

    field('Estudado',
      studiedIds.has(String(topic.id)) ? 'Sim' : 'Não'
    );

    for (const item of edictProgress.filter(
      x => String(x.topic_id) === String(topic.id)
    )) {
      field('Registro de progresso',item);
    }

    for (const item of edictLinks.filter(
      x => String(x.topic_id) === String(topic.id)
    )) {
      field('Vínculo de questão',item);
    }
  }
}field('Minutos concluídos',a.reduce((n,x)=>n+Number(x.completed_minutes??0),0));if(detail){for(const x of t.sort((a,b)=>Number(a.position)-Number(b.position)))field('Conteúdo',x);for(const x of a.sort((a,b)=>String(a.activity_date).localeCompare(String(b.activity_date))))field('Atividade',x);}}
 });
 // EXP04_MODULES_EXPORT_V1

 if(selected.has('5'))await run(
   'Banco de questões',
   async()=>{

    const bank = Array.from(byId.values());

    field('Questões disponíveis',bank.length);

    field(
      'Questões com gabarito confirmado',
      bank.filter(q=>q.payload.answerConfirmed===true).length
    );

    field(
      'Questões com elementos visuais',
      bank.filter(q=>Boolean(q.payload.visualAssets?.length)).length
    );

    const groups = new Map<string,Question[]>();

    for(const q of bank){

      const name = q.subject || 'Sem matéria';

      const group = groups.get(name) ?? [];

      group.push(q);

      groups.set(name,group);
    }

    field('Matérias representadas',groups.size);

    for(const [name,items] of Array.from(groups.entries()).sort(
      (a,b)=>a[0].localeCompare(b[0])
    )){

      add(name,'h3');

      field('Questões',items.length);

      field(
        'Assuntos distintos',
        new Set(
          items.map(q=>
            q.topic ||
            q.payload.legalClassification?.topic ||
            'Sem assunto'
          )
        ).size
      );

      if(!detail) continue;

      for(const [index,q] of items.entries()){

        const section = d.createElement('section');

        section.style.borderBottom='1px solid #ddd';
        section.style.paddingBottom='12px';

        d.body.append(section);

        add(
          'Questão '+(index+1),
          'h4',
          section
        );

        add(
          [
            q.topic,
            q.subtopic,
            q.legislation,
            q.article,
            q.banca || q.exam_board,
            q.payload.legalClassification?.examYear
          ].filter(Boolean).join(' | '),
          'p',
          section
        );

        if(q.payload.supportText){
          add(q.payload.supportText,'p',section);
        }

        await appendQuestionVisuals(
          q,section,'support'
        );

        add(q.prompt,'p',section);

        await appendQuestionVisuals(
          q,section,'prompt'
        );

        const options = q.type==='true_false'
          ? ['Verdadeiro','Falso']
          : q.payload.options ?? [];

        for(const [i,option] of options.entries()){

          const block = d.createElement('div');

          block.style.breakInside='avoid';

          section.append(block);

          add(
            String.fromCharCode(65+i)+') '+option,
            'p',
            block
          );

          await appendQuestionVisuals(
            q,block,'option',i
          );
        }

        if(answers){

          const correct = q.payload.correctIndex;

          add(
            'Gabarito: '+(
              q.payload.answerConfirmed===true &&
              typeof correct==='number' &&
              Number.isInteger(correct) &&
              correct>=0 &&
              correct<options.length
                ? String.fromCharCode(65+correct)
                : 'Não disponível'
            ),
            'p',
            section
          );

          add(
            q.explanation || 'Comentário não disponível.',
            'p',
            section
          );
        }
      }
    }

    add(
      'Este grupo representa as questões disponibilizadas '+
      'ao serviço de exportação, não necessariamente todo o '+
      'cadastro administrativo.'
    );
 });

 if(selected.has('6'))await run(
   'Progresso de aprendizagem',
   async()=>{

    const rows = await archiveRows(
      'question_progress',
      'question_id,attempts,correct_count,last_reviewed_at',
      userId,
      'question_id'
    );

    const attempts = rows.reduce(
      (n,r)=>n+(Number(r.attempts)||0),0
    );

    const correct = rows.reduce(
      (n,r)=>n+(Number(r.correct_count)||0),0
    );

    const studied = new Set(
      rows.filter(r=>Number(r.attempts)>0)
        .map(r=>String(r.question_id))
    );

    const available = Array.from(byId.values());

    const studiedAvailable = available.filter(
      q=>studied.has(String(q.id))
    ).length;

    field('Questões com progresso registrado',rows.length);
    field('Questões praticadas',studied.size);
    field('Tentativas acumuladas',attempts);
    field('Acertos acumulados',correct);

    field(
      'Aproveitamento acumulado',
      attempts>0
        ? (100*correct/attempts).toFixed(2)+'%'
        : 'Não disponível'
    );

    field(
      'Questões disponíveis ainda não praticadas',
      available.length-studiedAvailable
    );

    field(
      'Cobertura do banco disponível',
      available.length>0
        ? (100*studiedAvailable/available.length).toFixed(2)+'%'
        : 'Não disponível'
    );

    if(detail){

      add('Progresso individual','h3');

      for(const row of rows){

        const q = byId.get(String(row.question_id));

        add(
          q?.subject || 'Questão sem classificação atual',
          'h4'
        );

        field('Identificador',row.question_id);
        field('Assunto',q?.topic);
        field('Tentativas',row.attempts);
        field('Acertos',row.correct_count);
        field('Última revisão',row.last_reviewed_at);

        if(q){
          add(q.prompt);
        }
      }
    }

    add(
      'O progresso acumulado não equivale à agenda '+
      'de revisões futuras.'
    );
 });

 // EXP04_LAWS_REVIEW_EXPORT_V1

 if(selected.has('7'))await run(
   'Biblioteca legislativa',
   async()=>{

    const laws:Record<string,unknown>[] = [];

    // Biblioteca compartilhada: respeita as
    // permissoes de leitura existentes no Supabase.

    for(let offset=0;;offset+=500){

      const result = await supabase
        .from('law_articles')
        .select(
          'id,materia,titulo_lei,numero_artigo,'+
          'texto_artigo,tema,subtema,law_version,'+
          'law_identifier,is_verified,verified_at,'+
          'official_source,arquivo_pdf_path'
        )
        .order('id',{ascending:true})
        .range(offset,offset+499);

      if(result.error){
        throw new Error(result.error.message);
      }

      const batch = (result.data ?? []) as
        unknown as Record<string,unknown>[];

      laws.push(...batch);

      if(batch.length<500) break;
    }

    const verified = (law:Record<string,unknown>) =>
      law.is_verified===true &&
      Boolean(law.verified_at) &&
      Boolean(String(law.official_source??'').trim()) &&
      Boolean(String(law.texto_artigo??'').trim());

    const links = new Map<string,Set<string>>();

    for(const q of byId.values()){

      for(const device of
        q.payload.legalClassification?.devices ?? []){

        if(!device.lawArticleId) continue;

        const key = String(device.lawArticleId);

        const group = links.get(key) ??
          new Set<string>();

        group.add(String(q.id));

        links.set(key,group);
      }
    }

    field('Artigos disponíveis',laws.length);

    field(
      'Artigos conferidos',
      laws.filter(verified).length
    );

    field(
      'Artigos não conferidos',
      laws.filter(law=>!verified(law)).length
    );

    field(
      'Artigos com questões vinculadas',
      laws.filter(law=>
        Boolean(links.get(String(law.id))?.size)
      ).length
    );

    const groups = new Map<
      string,Record<string,unknown>[]
    >();

    for(const law of laws){

      const key = JSON.stringify([
        law.materia ?? 'Geral',
        law.law_identifier ??
          law.titulo_lei ??
          'Norma não identificada',
        law.law_version ?? 'Versão não definida'
      ]);

      const group = groups.get(key) ?? [];

      group.push(law);

      groups.set(key,group);
    }

    field('Grupos de normas e versões',groups.size);

    for(const [,items] of Array.from(groups.entries()).sort(
      (a,b)=>a[0].localeCompare(b[0],'pt-BR')
    )){

      const first = items[0];

      add(text(first.titulo_lei),'h3');

      field('Matéria',first.materia);
      field('Versão',first.law_version);
      field('Artigos',items.length);

      field(
        'Artigos conferidos',
        items.filter(verified).length
      );

      const linked = new Set<string>();

      for(const law of items){

        for(const id of
          links.get(String(law.id)) ?? []){

          linked.add(id);
        }
      }

      field('Questões distintas vinculadas',linked.size);

      if(!detail) continue;

      for(const law of items.sort(
        (a,b)=>String(a.numero_artigo).localeCompare(
          String(b.numero_artigo),
          'pt-BR',
          {numeric:true}
        )
      )){

        add(text(law.numero_artigo),'h4');

        field('Tema',law.tema);
        field('Subtema',law.subtema);

        field(
          'Conferência',
          verified(law)
            ? 'Conferido'
            : 'Não conferido'
        );

        field('Data da conferência',law.verified_at);
        field('Fonte oficial',law.official_source);

        field(
          'Questões vinculadas',
          links.get(String(law.id))?.size ?? 0
        );

        field(
          'PDF original cadastrado',
          law.arquivo_pdf_path ? 'Sim' : 'Não'
        );

        add(text(law.texto_artigo));
      }
    }

    add(
      'As vinculações consideram as questões '+
      'disponíveis ao serviço de exportação. '+
      'A conferência reflete o cadastro existente, '+
      'não uma nova verificação da legislação.'
    );
 });

 if(selected.has('8'))await run(
   'Agenda de revisão espaçada',
   async()=>{

    const rows = await archiveRows(
      'question_progress',
      'question_id,attempts,correct_count,'+
      'last_reviewed_at,next_review,interval_days',
      userId,
      'question_id'
    );

    const now = Date.now();

    const formatDate = (value:number) =>
      new Date(value).toLocaleDateString(
        'pt-BR',
        {timeZone:'America/Sao_Paulo'}
      );

    const scheduled = rows.filter(row=>{

      const timestamp = Number(row.next_review);

      return Number(row.attempts)>0 &&
        Number.isFinite(timestamp) &&
        timestamp>0 &&
        !Number.isNaN(new Date(timestamp).getTime()) &&
        byId.has(String(row.question_id));
    });

    const due = scheduled.filter(
      row=>isReviewDue(row.next_review,now)
    );

    const overdue = due.filter(
      row=>formatDate(Number(row.next_review))!==
        formatDate(now)
    );

    const today = due.filter(
      row=>formatDate(Number(row.next_review))===
        formatDate(now)
    );

    const future = scheduled.filter(
      row=>!isReviewDue(row.next_review,now)
    );

    add('Indicadores da agenda','h3');

    field('Revisões programadas',scheduled.length);
    field('Revisões disponíveis',due.length);
    field('Revisões atrasadas',overdue.length);
    field('Revisões de hoje',today.length);
    field('Revisões futuras',future.length);

    const getCycle = (
      row:Record<string,unknown>
    )=>{

      const interval = Number(row.interval_days ?? 1);

      if(interval<=1) return 1;
      if(interval<=7) return 7;
      if(interval<=15) return 15;

      return 30;
    };

    add('Distribuição por ciclo','h3');

    for(const cycle of [1,7,15,30]){

      const items = scheduled.filter(
        row=>getCycle(row)===cycle
      );

      add('Ciclo de '+cycle+' dia(s)','h4');

      field('Programadas',items.length);

      field(
        'Disponíveis',
        items.filter(row=>
          isReviewDue(row.next_review,now)
        ).length
      );

      field(
        'Futuras',
        items.filter(row=>
          !isReviewDue(row.next_review,now)
        ).length
      );
    }

    const subjects = new Map<
      string,Record<string,unknown>[]
    >();

    for(const row of scheduled){

      const q = byId.get(String(row.question_id));

      const subject = q?.subject || 'Geral';

      const items = subjects.get(subject) ?? [];

      items.push(row);

      subjects.set(subject,items);
    }

    add('Agenda por matéria','h3');

    for(const [subject,items] of
      Array.from(subjects.entries()).sort(
        (a,b)=>a[0].localeCompare(b[0],'pt-BR')
      )){

      add(subject,'h4');

      field('Programadas',items.length);

      field(
        'Disponíveis',
        items.filter(row=>
          isReviewDue(row.next_review,now)
        ).length
      );

      field(
        'Atrasadas',
        items.filter(row=>
          isReviewDue(row.next_review,now) &&
          formatDate(Number(row.next_review))!==
            formatDate(now)
        ).length
      );
    }

    if(detail){

      add('Agenda individual','h3');

      for(const row of scheduled.sort(
        (a,b)=>Number(a.next_review)-Number(b.next_review)
      )){

        const q = byId.get(String(row.question_id));

        add(q?.subject || 'Geral','h4');

        field('Questão',row.question_id);
        field('Assunto',q?.topic);
        field('Ciclo',getCycle(row)+' dia(s)');
        field('Tentativas',row.attempts);
        field('Acertos',row.correct_count);

        field(
          'Próxima revisão',
          formatDate(Number(row.next_review))
        );

        field(
          'Situação',
          !isReviewDue(row.next_review,now)
            ? 'Futura'
            : formatDate(Number(row.next_review))===
              formatDate(now)
                ? 'Hoje'
                : 'Atrasada'
        );

        if(q) add(q.prompt);
      }
    }

    add('Histórico de reagendamentos','h3');

    const history = await archiveRows(
      'review_schedule_history',
      'id,question_id,previous_review,new_review,created_at',
      userId
    );

    field('Reagendamentos registrados',history.length);

    if(detail){

      for(const row of history.sort(
        (a,b)=>String(a.created_at).localeCompare(
          String(b.created_at)
        )
      )){

        add('Reagendamento','h4');

        field('Questão',row.question_id);
        field('Registro',row.created_at);

        for(const [label,value] of [
          ['Data anterior',row.previous_review],
          ['Nova data',row.new_review]
        ] as const){

          const timestamp = Number(value);

          field(
            label,
            Number.isFinite(timestamp) &&
            timestamp>0 &&
            !Number.isNaN(new Date(timestamp).getTime())
              ? formatDate(timestamp)
              : 'Não disponível'
          );
        }
      }
    }

    add(
      'Agenda calculada na data de emissão, '+
      'considerando o horário de São Paulo. '+
      'Nenhuma revisão foi alterada por este relatório.'
    );
 });

 // EXP04_FLASHCARDS_EXPORT_V1

 if(selected.has('9'))await run(
   'Flashcards e cadernos',
   async()=>{

    type Flash = {
      id:string;
      front:string;
      back:string;
      due:number;
      interval:number;
      questionId?:string;
      reviews?:number;
      correctReviews?:number;
    };

    type Page = {
      id:string;
      title:string;
      html:string;
      cards?:Flash[];
      questionId?:string;
    };

    type Book = {
      id:string;
      title:string;
      subject:string;
      pages:Page[];
    };

    type NotebookDocument = {
      books:Book[];
    };

    const valid = (
      value:unknown
    ):value is NotebookDocument =>{

      if(!value || typeof value!=='object'){
        return false;
      }

      const books = (value as NotebookDocument).books;

      return Array.isArray(books) &&
        books.every(b=>
          b &&
          typeof b.id==='string' &&
          typeof b.title==='string' &&
          typeof b.subject==='string' &&
          Array.isArray(b.pages) &&
          b.pages.every(p=>
            p &&
            typeof p.id==='string' &&
            typeof p.title==='string' &&
            typeof p.html==='string' &&
            (
              p.cards===undefined ||
              (
                Array.isArray(p.cards) &&
                p.cards.every(c=>
                  c &&
                  typeof c.id==='string' &&
                  typeof c.front==='string' &&
                  typeof c.back==='string' &&
                  Number.isFinite(c.due) &&
                  Number.isFinite(c.interval)
                )
              )
            )
          )
        );
    };

    const remote = await supabase
      .from('study_notebooks')
      .select('document,revision')
      .eq('user_id',userId)
      .maybeSingle();

    let local:{
      doc?:unknown;
      revision?:number;
      pending?:boolean;
    } | null = null;

    try{

      local = JSON.parse(
        localStorage.getItem(
          'decorei:notebooks:v1:'+userId
        ) ?? 'null'
      );

    }catch{
      add('Cópia local indisponível ou inválida.');
    }

    let document:NotebookDocument;
    let source:string;
    let revision:number;

    const remoteDocument =
      remote.data?.document ?? {books:[]};

    const remoteRevision =
      Number(remote.data?.revision ?? 0);

    if(remote.error){

      if(!local || !valid(local.doc)){
        throw new Error(remote.error.message);
      }

      document = local.doc;
      source = 'Cópia local; leitura remota indisponível';
      revision = Number(local.revision ?? 0);

    }else{

      if(!valid(remoteDocument)){
        throw new Error('Documento remoto inválido.');
      }

      if(local?.pending && valid(local.doc)){

        if(local.revision!==remoteRevision){

          const useLocal = await uiConfirm(
            'Existem versões divergentes dos cadernos. '+
            'OK exporta a versão local. '+
            'Cancelar exporta a versão remota. '+
            'Nenhuma versão será alterada.'
          );

          document = useLocal
            ? local.doc
            : remoteDocument;

          source = useLocal
            ? 'Versão local em conflito'
            : 'Versão remota em conflito';

          revision = useLocal
            ? Number(local.revision ?? 0)
            : remoteRevision;

        }else{

          document = local.doc;
          source = 'Versão local com sincronização pendente';
          revision = Number(local.revision ?? 0);
        }

      }else{

        document = remoteDocument;
        source = 'Versão remota';
        revision = remoteRevision;
      }
    }

    const books = document.books;

    const pages = books.flatMap(
      book=>book.pages
    );

    const cards = pages.flatMap(
      page=>page.cards ?? []
    );

    const now = Date.now();

    const reviews = cards.reduce(
      (n,c)=>n+Math.max(0,Number(c.reviews)||0),
      0
    );

    const correctReviews = cards.reduce(
      (n,c)=>n+Math.max(0,Number(c.correctReviews)||0),
      0
    );

    const percentage = (
      correct:number,
      total:number
    )=>total>0
      ? (100*correct/total).toFixed(2)+'%'
      : 'Não disponível';

    field('Origem dos dados',source);
    field('Revisão do documento',revision);
    field('Cadernos',books.length);
    field('Páginas',pages.length);
    field('Flashcards',cards.length);

    field(
      'Flashcards disponíveis',
      cards.filter(c=>c.due<=now).length
    );

    field(
      'Flashcards futuros',
      cards.filter(c=>c.due>now).length
    );

    field(
      'Flashcards inéditos',
      cards.filter(c=>!c.reviews).length
    );

    field('Revisões realizadas',reviews);
    field('Revisões corretas',correctReviews);

    field(
      'Aproveitamento',
      percentage(correctReviews,reviews)
    );

    add('Distribuição por intervalo','h3');

    for(const interval of [0,1,7,15,30]){

      field(
        interval===0
          ? 'Sem intervalo inicial'
          : interval+' dia(s)',
        cards.filter(c=>c.interval===interval).length
      );
    }

    for(const book of books){

      add(book.title,'h3');

      const bookCards = book.pages.flatMap(
        page=>page.cards ?? []
      );

      field('Matéria',book.subject);
      field('Páginas',book.pages.length);
      field('Flashcards',bookCards.length);

      field(
        'Disponíveis para revisão',
        bookCards.filter(c=>c.due<=now).length
      );

      if(!detail) continue;

      for(const page of book.pages){

        add(page.title,'h4');

        field(
          'Questão vinculada',
          page.questionId
        );

        const pageCards = page.cards ?? [];

        field('Flashcards',pageCards.length);

        for(const [index,card] of pageCards.entries()){

          const section = d.createElement('section');

          section.style.breakInside='avoid';
          section.style.borderBottom='1px solid #ddd';
          section.style.paddingBottom='10px';

          d.body.append(section);

          add(
            'Flashcard '+(index+1),
            'h4',
            section
          );

          add(
            'Pergunta: '+card.front,
            'p',
            section
          );

          if(answers){

            add(
              'Resposta: '+card.back,
              'p',
              section
            );
          }

          add(
            'Intervalo: '+card.interval+' dia(s)',
            'p',
            section
          );

          add(
            'Revisões: '+(card.reviews ?? 0),
            'p',
            section
          );

          add(
            'Acertos: '+(card.correctReviews ?? 0),
            'p',
            section
          );

          const date = new Date(card.due);

          add(
            'Próxima revisão: '+(
              card.due<=0
                ? 'Disponível imediatamente'
                : Number.isNaN(date.getTime())
                  ? 'Data inválida'
                  : date.toLocaleDateString(
                      'pt-BR',
                      {timeZone:'America/Sao_Paulo'}
                    )
            ),
            'p',
            section
          );

          if(card.questionId){

            add(
              'Questão vinculada: '+card.questionId,
              'p',
              section
            );
          }
        }
      }
    }

    add(
      'Exportação somente para leitura. '+
      'Nenhum caderno, flashcard, intervalo ou '+
      'registro de revisão foi modificado.'
    );
 });

 // EXP04_REPORTS_EXPORT_V1

 if(selected.has('10'))await run(
   'Reportes administrativos',
   async()=>{

    const rows:Record<string,unknown>[] = [];

    for(let offset=0;;offset+=500){

      const result = await supabase
        .from('question_reports')
        .select(
          'id,question_id,reason,comment,status,created_at'
        )
        .eq('reported_by',userId)
        .order('id',{ascending:true})
        .range(offset,offset+499);

      if(result.error){
        throw new Error(result.error.message);
      }

      const batch = (result.data ?? []) as
        unknown as Record<string,unknown>[];

      rows.push(...batch);

      if(batch.length<500) break;
    }

    const labels:Record<string,string> = {
      pending:'Pendente',
      reviewing:'Em análise',
      resolved:'Resolvido'
    };

    const pending = rows.filter(
      r=>r.status==='pending'
    ).length;

    const reviewing = rows.filter(
      r=>r.status==='reviewing'
    ).length;

    const resolved = rows.filter(
      r=>r.status==='resolved'
    ).length;

    add('Indicadores gerais','h3');

    field('Reportes registrados',rows.length);

    field(
      'Questões distintas reportadas',
      new Set(
        rows.map(r=>String(r.question_id))
      ).size
    );

    field('Pendentes',pending);
    field('Em análise',reviewing);
    field('Resolvidos',resolved);
    field('Aguardando resolução',pending+reviewing);

    field(
      'Situação não identificada',
      rows.length-pending-reviewing-resolved
    );

    field(
      'Taxa de resolução',
      rows.length>0
        ? (100*resolved/rows.length).toFixed(2)+'%'
        : 'Não disponível'
    );

    const reasons = new Map<string,number>();
    const subjects = new Map<string,number>();
    const months = new Map<string,number>();

    const increment = (
      map:Map<string,number>,
      key:string
    )=>{
      map.set(key,(map.get(key)??0)+1);
    };

    for(const row of rows){

      const q = byId.get(String(row.question_id));

      increment(
        reasons,
        String(row.reason || 'Motivo não informado')
      );

      increment(
        subjects,
        q?.subject || 'Sem classificação atual'
      );

      const date = new Date(String(row.created_at));

      increment(
        months,
        Number.isNaN(date.getTime())
          ? 'Data indisponível'
          : date.toISOString().slice(0,7)
      );
    }

    const renderGroup = (
      title:string,
      group:Map<string,number>,
      chronological=false
    )=>{

      add(title,'h3');

      const entries = Array.from(group.entries());

      entries.sort((a,b)=>
        chronological
          ? a[0].localeCompare(b[0])
          : b[1]-a[1] ||
            a[0].localeCompare(b[0],'pt-BR')
      );

      if(!entries.length){
        add('Nenhum registro disponível.');
      }

      for(const [name,count] of entries){
        field(name,count);
      }
    };

    renderGroup('Reportes por motivo',reasons);
    renderGroup('Reportes por matéria',subjects);
    renderGroup('Evolução mensal',months,true);

    add('Pendências por questão','h3');

    const openReports = new Map<
      string,Record<string,unknown>[]
    >();

    for(const row of rows){

      if(
        row.status!=='pending' &&
        row.status!=='reviewing'
      ) continue;

      const key = String(row.question_id);

      const group = openReports.get(key) ?? [];

      group.push(row);

      openReports.set(key,group);
    }

    if(!openReports.size){
      add('Nenhuma pendência registrada.');
    }

    for(const [id,items] of
      Array.from(openReports.entries()).sort(
        (a,b)=>b[1].length-a[1].length
      )){

      const q = byId.get(id);

      add(q?.subject || 'Questão '+id,'h4');

      field('Identificador',id);
      field('Assunto',q?.topic);
      field('Reportes em aberto',items.length);

      if(detail && q){
        add(q.prompt);
      }
    }

    if(detail){

      add('Histórico individual dos reportes','h3');

      const sorted = [...rows].sort(
        (a,b)=>String(b.created_at).localeCompare(
          String(a.created_at)
        )
      );

      for(const [index,row] of sorted.entries()){

        const q = byId.get(String(row.question_id));

        const section = d.createElement('section');

        section.style.borderBottom='1px solid #ddd';
        section.style.paddingBottom='12px';
        section.style.marginBottom='12px';

        d.body.append(section);

        add(
          'Reporte '+(index+1),
          'h4',
          section
        );

        for(const [label,value] of [
          ['Identificador',row.id],
          ['Questão',row.question_id],
          ['Data',row.created_at],
          ['Matéria atual',q?.subject],
          ['Assunto atual',q?.topic],
          ['Motivo',row.reason],
          [
            'Situação',
            labels[String(row.status)] ??
              'Não identificada'
          ],
          ['Comentário',row.comment]
        ] as const){

          add(
            label+': '+text(value),
            'p',
            section
          );
        }

        if(q){

          add(
            'Enunciado da versão atual',
            'h4',
            section
          );

          if(q.payload.supportText){
            add(q.payload.supportText,'p',section);
          }

          await appendQuestionVisuals(
            q,section,'support'
          );

          add(q.prompt,'p',section);

          await appendQuestionVisuals(
            q,section,'prompt'
          );

          const options = q.type==='true_false'
            ? ['Verdadeiro','Falso']
            : q.payload.options ?? [];

          for(const [i,option] of options.entries()){

            const block = d.createElement('div');

            block.style.breakInside='avoid';

            section.append(block);

            add(
              String.fromCharCode(65+i)+') '+option,
              'p',
              block
            );

            await appendQuestionVisuals(
              q,block,'option',i
            );
          }

        }else{

          add(
            'Questão indisponível no banco exportado.',
            'p',
            section
          );
        }
      }
    }

    add(
      'Este relatório contempla os reportes do '+
      'usuário autenticado. Os enunciados e as '+
      'classificações correspondem ao banco atual. '+
      'Nenhum reporte foi alterado ou resolvido '+
      'automaticamente.'
    );
 });

 if(selected.has('11'))await run('Gamificação e evolução',async()=>{await appendGamificationReport(userId,detail,add);});
 const imageResults = await Promise.allSettled(Array.from(d.images).map(img => img.decode()));
 add('Verificação de integridade da exportação','h2');
 field('Seções com falha de leitura',sectionFailures.length ? sectionFailures.join('; ') : 'Nenhuma');
 field('Imagens com falha de carregamento',imageResults.filter(x=>x.status==='rejected').length);
 add('O relatório não inclui alterações locais ainda não sincronizadas.');

 const current=await supabase.auth.getUser();if(current.error||current.data.user?.id!==userId){w.close();throw new Error('Sessão alterada durante a exportação.');}add('Leitura paginada, sem snapshot transacional. Confira imagens e seções antes de imprimir.');if(button)button.disabled=false;
}


// EXP03_STATS_REPORT_V1

export interface StatsExportSection {
  title: string;
  lines: string[];
}

export async function printStatsReport(
  title: string,
  summary: StatsExportSection[],
  details: StatsExportSection[] = []
) {

  const selection = await showExportDialog(
    title,
    [],
    {detail:true}
  );

  if(!selection) return;

  const {add} = openReport(title);

  add('DecoreiLei — Estatísticas de aprendizagem');
  add('Emitido em: '+new Date().toLocaleString('pt-BR'));

  add(
    selection.detail
      ? 'Modalidade: relatório detalhado'
      : 'Modalidade: relatório resumido'
  );

  const sections = selection.detail
    ? [...summary,...details]
    : summary;

  for(const section of sections){

    add(section.title,'h2');

    if(!section.lines.length){
      add('Nenhum registro disponível.');
      continue;
    }

    for(const line of section.lines){
      add(line);
    }
  }

  add(
    'Fonte: indicadores calculados pelo módulo Estatísticas no momento da solicitação.'
  );
}


// GAM05_H2_EXPORT_V1

async function appendGamificationReport(
  userId:string,
  detail:boolean,
  add:(text:string,tag?:string)=>unknown
) {

  const [game,subjects] = await Promise.all([
    loadGamification(userId),
    loadSubjectEvolution(userId)
  ]);

  const s = game.summary;

  add('Experiência e classificação','h3');
  add('XP total: '+s.xp);
  add('XP histórico: '+s.legacyXp);
  add('XP por aprendizagem: '+s.earnedXp);
  add('Nível: '+s.level);
  add('Patente: '+s.rank);
  add('Estrelas: '+s.stars);

  add('Conquistas','h3');

  add(
    'Medalhas conquistadas: '+
    game.achievements.achievements.filter(a=>a.unlocked).length+
    '/'+game.achievements.achievements.length
  );

  for (const item of game.achievements.achievements) {

    if (!detail && !item.unlocked) continue;

    add(item.title,'h4');

    add(
      item.unlocked
        ? 'Conquistada'
        : 'Em desenvolvimento'
    );

    add('Progresso: '+item.value+'/'+item.target);

    if (item.unlockedAt) {
      add(
        'Data: '+
        new Date(item.unlockedAt).toLocaleString('pt-BR')
      );
    }

    if (detail) add(item.description);

  }

  add('Metas de aprendizagem','h3');

  for (const goal of game.goals) {

    add(goal.title,'h4');

    add(
      'Progresso: '+goal.currentValue+'/'+goal.target
    );

    add(
      goal.completed
        ? 'Concluída'
        : goal.available
          ? 'Em desenvolvimento'
          : 'Indisponível'
    );

  }

  add('Evolução por matéria','h3');

  for (const row of subjects) {

    add(row.subject,'h4');

    add(
      'Precisão: '+
      (row.accuracy === null
        ? 'Sem respostas'
        : row.accuracy+'%')
    );

    add(
      'Questões distintas: '+
      row.answered+'/'+row.bankTotal
    );

    add('Cobertura: '+row.coverage+'%');
    add('XP conquistado: '+row.earnedXp);

    add(
      'Domínio: '+
      (row.mastered
        ? 'Alcançado'
        : row.answered < 30
          ? 'Amostra insuficiente'
          : 'Em desenvolvimento')
    );

    if (detail) {

      add('Acertos atuais: '+row.correct);
      add('Erros atuais: '+row.incorrect);
      add('Erros recuperados: '+row.recovered);
      add('Revisões programadas: '+row.scheduledReviews);
      add('Artigos lidos: '+row.lawReadings);
      add('Flashcards dominados: '+row.masteredFlashcards);

    }

  }

  if (detail) {

    add('Histórico de XP','h3');

    const limit = 100;
    const seen = new Set<string>();

    for (let offset=0;;offset+=limit) {

      const events = await loadXpHistory(
        userId,offset,limit
      );

      for (const event of events) {

        if (seen.has(event.id)) continue;

        seen.add(event.id);

        add(
          new Date(event.created_at).toLocaleString('pt-BR')+
          ' | +'+event.xp+' XP | '+
          (event.subject ?? 'Sem matéria')+
          ' | '+event.reason
        );

        add(
          'Origem: '+event.source+
          ' | Complexidade: '+
          (event.complexity ?? 'Não aplicável')
        );

      }

      if (events.length < limit) break;

    }

  }

  add(
    'Fonte: Supabase. Cobertura do banco ativo e precisão pela última resposta. XP histórico não atribuído artificialmente às matérias.'
  );

}

export async function printGamificationReport(
  userId:string
) {

  const selection = await showExportDialog(
    'Exportar gamificação',
    [],
    {detail:true}
  );

  if (!selection) return;

  const {w,d,add} = openReport(
    'DecoreiLei — Gamificação e evolução'
  );

  const button = d.querySelector('button');

  if (button) button.disabled = true;

  try {

    await appendGamificationReport(
      userId,
      selection.detail,
      add
    );

    const auth = await supabase.auth.getUser();

    if (auth.error || auth.data.user?.id !== userId) {
      throw new Error('Sessão alterada.');
    }

    if (button) button.disabled = false;

  } catch(e) {

    w.close();
    throw e;

  }

}
