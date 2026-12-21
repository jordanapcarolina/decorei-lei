import { supabase } from './supabaseClient';
import { prepareLexAttachment } from './lexAttachmentService';
import type { LexAttachment } from './lexAttachmentService';

const BUCKET='lex-attachments';

export type StoredLexAttachment={
  id:string;
  user_id:string;
  conversation_id:string;
  message_id:string;
  original_name:string;
  storage_path:string;
  mime_type:string;
  size_bytes:number;
  kind:'document'|'image';
  created_at:string;
};

function mimeType(name:string){
  const types:Record<string,string>={
    pdf:'application/pdf',
    docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    txt:'text/plain',
    md:'text/markdown',
    png:'image/png',
    jpg:'image/jpeg',
    jpeg:'image/jpeg',
    webp:'image/webp'
  };

  const mime=types[name.split('.').pop()?.toLowerCase()??''];

  if(!mime)throw new Error('Formato não suportado.');

  return mime;
}

export async function listLexAttachments(
  userId:string,
  conversationId?:string
):Promise<StoredLexAttachment[]>{
  const rows:StoredLexAttachment[]=[];

  for(let offset=0;;offset+=200){
    let query=supabase.from('lex_attachments')
      .select('*')
      .eq('user_id',userId)
      .order('created_at',{ascending:true})
      .order('id',{ascending:true})
      .range(offset,offset+199);

    if(conversationId){
      query=query.eq('conversation_id',conversationId);
    }

    const result=await query;

    if(result.error)throw result.error;

    const page=(result.data??[]) as StoredLexAttachment[];

    rows.push(...page);

    if(page.length<200)break;
  }

  return rows;
}

export async function persistLexAttachments(
  userId:string,
  conversationId:string,
  messageId:string,
  items:LexAttachment[]
){
  const uploaded:string[]=[];
  const inserted:string[]=[];

  try{
    for(const item of items){
      const id=crypto.randomUUID();
      const path=`${userId}/${conversationId}/${id}`;
      const mime=mimeType(item.name);

      const upload=await supabase.storage
        .from(BUCKET)
        .upload(path,item.originalFile,{
          contentType:mime,
          upsert:false
        });

      if(upload.error)throw upload.error;

      uploaded.push(path);

      const saved=await supabase.from('lex_attachments')
        .insert({
          id,
          user_id:userId,
          conversation_id:conversationId,
          message_id:messageId,
          original_name:item.name,
          storage_path:path,
          mime_type:mime,
          size_bytes:item.size,
          kind:item.kind
        });

      if(saved.error)throw saved.error;

      inserted.push(id);
    }
  }catch(e){
    let cleanupFailed=false;

    if(uploaded.length){
      const removed=await supabase.storage
        .from(BUCKET).remove(uploaded);

      cleanupFailed=Boolean(removed.error);
    }

    if(inserted.length&&!cleanupFailed){
      const removed=await supabase
        .from('lex_attachments')
        .delete()
        .eq('user_id',userId)
        .in('id',inserted);

      cleanupFailed=Boolean(removed.error);
    }

    throw new Error(
      'Falha ao salvar anexos: '+
      String((e as {message?:string})?.message??e)+
      (cleanupFailed?' Limpeza incompleta.':'')
    );
  }
}

export async function getStoredFile(
  userId:string,
  row:StoredLexAttachment
){
  if(
    row.user_id!==userId||
    row.storage_path!==`${userId}/${row.conversation_id}/${row.id}`
  ){
    throw new Error('Arquivo não autorizado.');
  }

  const before=await supabase.auth.getUser();
  if(before.error||before.data.user?.id!==userId)throw new Error('Sessão alterada.');
  const result=await supabase.storage
    .from(BUCKET).download(row.storage_path);

  if(result.error)throw result.error;
  if(!result.data)throw new Error('Arquivo indisponível.');

  const after=await supabase.auth.getUser();
  if(after.error||after.data.user?.id!==userId)throw new Error('Sessão alterada.');
  if(result.data.size!==row.size_bytes)throw new Error('Tamanho do arquivo divergente.');
  return new File([result.data],row.original_name,{
    type:row.mime_type
  });
}

export async function restoreLexAttachment(
  userId:string,
  row:StoredLexAttachment
):Promise<LexAttachment>{
  const file=await getStoredFile(userId,row);
  const item=await prepareLexAttachment(file);

  return {...item,storedId:row.id};
}

export async function downloadLexAttachment(
  userId:string,
  row:StoredLexAttachment
){
  const file=await getStoredFile(userId,row);
  const url=URL.createObjectURL(file);
  const link=document.createElement('a');

  link.href=url;
  link.download=row.original_name;

  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export async function removeLexConversationFiles(
  userId:string,
  conversationId?:string
){
  const rows=await listLexAttachments(userId,conversationId);

  for(let i=0;i<rows.length;i+=50){
    const batch=rows.slice(i,i+50);

    const result=await supabase.storage
      .from(BUCKET)
      .remove(batch.map(row=>row.storage_path));

    if(result.error)throw result.error;

    const deleted=await supabase.from('lex_attachments')
      .delete()
      .eq('user_id',userId)
      .in('id',batch.map(row=>row.id));

    if(deleted.error)throw deleted.error;
  }
}