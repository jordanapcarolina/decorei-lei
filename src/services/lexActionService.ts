// LEX_G_ACTION_GUARD_V1
import { supabase } from './supabaseClient';

export const LEX_ACTION_TYPES = [
  'prepare_study_session',
  'prepare_review_session',
  'prepare_simulation',
  'generate_questions',
  'import_generated_questions',
  'export_errors'
] as const;

export type LexActionType = typeof LEX_ACTION_TYPES[number];

export type LexActionStatus =
  | 'proposed'
  | 'confirmed'
  | 'executed'
  | 'failed'
  | 'cancelled';

export type LexActionParameters = Record<string,unknown>;

export interface LexAction {
  id:string;
  user_id:string;
  action_type:LexActionType;
  parameters:LexActionParameters;
  status:LexActionStatus;
  result:LexActionParameters|null;
  created_at:string;
  executed_at:string|null;
}

type ActionHandler = (
  parameters:LexActionParameters
)=>Promise<LexActionParameters>;

type ActionHandlers = Partial<
  Record<LexActionType,ActionHandler>
>;

const runningActions=new Set<string>();

function validateType(type:LexActionType){
  if(!LEX_ACTION_TYPES.includes(type)){
    throw new Error('Ação não autorizada.');
  }
}

async function verifyUser(userId:string){
  const {data,error}=await supabase.auth.getUser();

  if(error||!data.user||data.user.id!==userId){
    throw new Error('Sessão de usuário inválida.');
  }
}

export async function proposeLexAction(
  userId:string,
  type:LexActionType,
  parameters:LexActionParameters
):Promise<LexAction>{
  await verifyUser(userId);
  validateType(type);

  if(JSON.stringify(parameters).length>250000){
    throw new Error('Parâmetros da ação muito extensos.');
  }

  const result=await supabase
    .from('lex_action_logs')
    .insert({
      user_id:userId,
      action_type:type,
      parameters,
      status:'proposed'
    })
    .select('*')
    .single();

  if(result.error)throw result.error;
  if(!result.data)throw new Error('Proposta não registrada.');

  return result.data as LexAction;
}

export async function getLexAction(
  userId:string,
  actionId:string
):Promise<LexAction>{
  await verifyUser(userId);

  const result=await supabase
    .from('lex_action_logs')
    .select('*')
    .eq('user_id',userId)
    .eq('id',actionId)
    .single();

  if(result.error)throw result.error;
  if(!result.data)throw new Error('Ação não localizada.');

  return result.data as LexAction;
}

async function transition(
  userId:string,
  actionId:string,
  expected:LexActionStatus,
  next:LexActionStatus,
  result?:LexActionParameters
):Promise<LexAction>{
  await verifyUser(userId);
  const changes:Record<string,unknown>={status:next};

  if(result!==undefined){
    changes.result=result;
  }

  if(next==='executed'||next==='failed'){
    changes.executed_at=new Date().toISOString();
  }

  const updated=await supabase
    .from('lex_action_logs')
    .update(changes)
    .eq('user_id',userId)
    .eq('id',actionId)
    .eq('status',expected)
    .select('*')
    .maybeSingle();

  if(updated.error)throw updated.error;

  if(!updated.data){
    throw new Error(
      'A ação já foi processada ou mudou de estado.'
    );
  }

  return updated.data as LexAction;
}

export async function cancelLexAction(
  userId:string,
  actionId:string
):Promise<LexAction>{
  await verifyUser(userId);

  return transition(
    userId,actionId,'proposed','cancelled'
  );
}

export async function confirmAndExecuteLexAction(
  userId:string,
  actionId:string,
  handlers:ActionHandlers
):Promise<LexAction>{
  const key=`${userId}:${actionId}`;

  if(runningActions.has(key)){
    throw new Error('Ação já em processamento.');
  }

  runningActions.add(key);

  try{
    const action=await getLexAction(userId,actionId);

    validateType(action.action_type);

    if(action.status!=='proposed'){
      throw new Error('Ação indisponível para confirmação.');
    }

    const handler=handlers[action.action_type];

    if(typeof handler!=='function'){
      throw new Error('Operação ainda não implementada.');
    }

    const confirmed=await transition(
      userId,actionId,'proposed','confirmed'
    );

    let outcome:LexActionParameters;

    try{
      await verifyUser(userId);
      outcome=await handler(confirmed.parameters);

      if(!outcome || typeof outcome !== 'object' || Array.isArray(outcome)){
        throw new Error('Resultado da operacao nao confirmado.');
      }
    }catch(e){
      const message=String(
        (e as {message?:string})?.message??e
      ).slice(0,2000);

      return await transition(
        userId,
        actionId,
        'confirmed',
        'failed',
        {message,requiresReview:true,automaticRetry:false}
      );
    }

    try{
      return await transition(
        userId,
        actionId,
        'confirmed',
        'executed',
        outcome
      );
    }catch{
      throw new Error(
        'Operação retornou resultado, mas a auditoria não foi confirmada. Verifique antes de repetir.'
      );
    }
  }finally{
    runningActions.delete(key);
  }
}

export async function listRecentLexActions(
  userId:string
):Promise<LexAction[]>{
  await verifyUser(userId);

  const result=await supabase
    .from('lex_action_logs')
    .select('*')
    .eq('user_id',userId)
    .order('created_at',{ascending:false})
    .limit(100);

  if(result.error)throw result.error;

  return (result.data??[]) as LexAction[];
}