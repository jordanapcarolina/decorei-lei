import {
  extractLexPdf,
  describeLexExtraction
} from './lexDocumentProcessingService';

/* LEX_F_FINAL_V1 */

import type { LexVisualInput } from './lexStudiumService';

export type LexAttachment = {
  id:string;
  name:string;
  size:number;
  originalFile:File;
  storedId?:string;
  kind:'document'|'image';
  text?:string;
  visual?:LexVisualInput;
};

export const MAX_ATTACHMENT_BYTES=10*1024*1024;
export const MAX_ATTACHMENTS=5;
export const MAX_ATTACHMENT_TEXT=250000;

function toBase64(file:File):Promise<string>{
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();

    reader.onerror=()=>reject(
      new Error('Não foi possível ler '+file.name)
    );

    reader.onload=()=>{
      const result=String(reader.result??'');
      const index=result.indexOf(',');

      if(index<0){
        reject(new Error('Arquivo inválido.'));
        return;
      }

      resolve(result.slice(index+1));
    };

    reader.readAsDataURL(file);
  });
}

export async function prepareLexAttachment(
  file:File
):Promise<LexAttachment>{
  if(!file.size){
    throw new Error('Arquivo vazio: '+file.name);
  }

  if(file.size>MAX_ATTACHMENT_BYTES){
    throw new Error('Arquivo excede 10 MB: '+file.name);
  }

  const extension=file.name.split('.').pop()?.toLowerCase();

  const base={
    id:crypto.randomUUID(),
    name:file.name,
    size:file.size,
    originalFile:file
  };

  if(extension==='txt'||extension==='md'){
    const text=await file.text();

    if(!text.trim()){
      throw new Error('Documento sem texto legível.');
    }

    if(text.length>MAX_ATTACHMENT_TEXT){
      throw new Error(
        'Documento muito extenso. Divida-o em partes menores.'
      );
    }

    return {...base,kind:'document',text};
  }

  if(extension==='docx'){
    // LEX_LAZY_DOCX_V1
    const {default:mammoth}=await import('mammoth');
    const result=await mammoth.extractRawText({
      arrayBuffer:await file.arrayBuffer()
    });

    const text=result.value;

    if(!text.trim()){
      throw new Error(
        'DOCX sem texto extraível. Experimente converter para PDF.'
      );
    }

    if(text.length>MAX_ATTACHMENT_TEXT){
      throw new Error(
        'DOCX muito extenso. Divida-o em partes menores.'
      );
    }

    return {...base,kind:'document',text};
  }

  if(extension==='pdf'){

    let extraction:Awaited<ReturnType<typeof extractLexPdf>>
      | undefined;

    try {
      extraction=await extractLexPdf(file);
    } catch {
      // O fluxo visual existente continua disponivel.
    }

    if(extraction && extraction.text.trim()){

      const report=describeLexExtraction(extraction);

      const visualRequestPossible=
        file.size<=7*1024*1024;

      return {
        ...base,
        kind:'document',
        text:report+'\n\n'+extraction.text,
        ...(visualRequestPossible ? {
          visual:{
            mimeType:'application/pdf',
            data:await toBase64(file),
            label:'PDF original: '+file.name
          }
        } : {})
      };
    }

    if(file.size>7*1024*1024){
      throw new Error(
        'PDF sem texto extraivel e acima do limite visual. Divida o arquivo.'
      );
    }
  }

  const types:Record<string,string>={
    pdf:'application/pdf',
    png:'image/png',
    jpg:'image/jpeg',
    jpeg:'image/jpeg',
    webp:'image/webp'
  };

  const mimeType=types[extension??''];

  if(!mimeType){
    throw new Error('Formato não suportado: '+file.name);
  }

  const data=await toBase64(file);

  return {
    ...base,
    kind:extension==='pdf'?'document':'image',
    visual:{
      mimeType,
      data,
      label:'Arquivo anexado: '+file.name
    }
  };
}