import { supabase } from './supabaseClient';

// LEX_C_FINAL_V1

export type MemoryCategory =
  'academic' | 'preference' | 'difficulty' |
  'strategy' | 'goal' | 'summary';

// LEX_D_FINAL_V1
export interface LexMemory {
  project_id: string | null;
  id: string;
  category: MemoryCategory;
  subject: string | null;
  content: string;
  confirmed: boolean;
  active: boolean;
  updated_at: string;
}

export async function loadLexMemories(
  userId: string,
  projectId: string | null = null,
  includeGlobal = false
) {
  const all: LexMemory[] = [];
  const pageSize = 200;

  for (let offset = 0; ; offset += pageSize) {
    let request = supabase
      .from('lex_memories')
      .select('id,category,subject,content,confirmed,active,updated_at,project_id')
      .eq('user_id', userId);

    request = projectId
      ? includeGlobal
        ? request.or(`project_id.is.null,project_id.eq.${projectId}`)
        : request.eq('project_id', projectId)
      : request.is('project_id', null);

    const result = await request
      .order('updated_at', { ascending: false })
      .order('id')
      .range(offset, offset + pageSize - 1);

    if (result.error) throw result.error;

    const rows = (result.data ?? []) as LexMemory[];
    all.push(...rows);

    if (rows.length < pageSize) break;
  }

  return all;
}

export async function saveLexMemory(
  userId: string,
  content: string,
  category: MemoryCategory,
  subject: string,
  id?: string,
  origin: 'manual' | 'automatic' = 'manual',
  projectId: string | null = null
) {
  const clean = content.trim();

  const normalized = clean.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (
    /senha|password|api.?key|token|cpf|telefone|endereco|diagnostico|medicamento|saude|sexual|religiao|politic|cartao|conta bancaria|peso|\d{8,}|@|gsk_|aiza/.test(normalized)
  ) {
    throw new Error(
      'Nao registre credenciais ou informacoes pessoais sensiveis na memoria academica.'
    );
  }

  if (subject.trim().length > 150) {
    throw new Error('Informe uma materia de ate 150 caracteres.');
  }

  if (!clean || clean.length > 2000) {
    throw new Error('Informe uma memória de até 2000 caracteres.');
  }

  const values = {
    content: clean,
    category,
    subject: subject.trim() || null,
    confirmed: true,
    active: true,
    updated_at: new Date().toISOString()
  };

  const auth = await supabase.auth.getUser();
  if (auth.error || auth.data.user?.id !== userId) throw new Error('Sessão alterada.');
  const update = supabase.from('lex_memories').update(values).eq('id', id ?? '').eq('user_id', userId);
  const result = id
    ? await (projectId ? update.eq('project_id', projectId) : update.is('project_id', null))
        .select('id').single()
    : await supabase.from('lex_memories')
        .insert({
          ...values,
          user_id: userId,
          source_reference: { origin },
          project_id: projectId
        })
        .select('id').single();

  if (result.error) throw result.error;
}

export async function toggleLexMemory(
  userId: string,
  id: string,
  active: boolean
) {
  const result = await supabase.from('lex_memories')
    .update({ active, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('id', id)
    .select('id').single();

  if (result.error) throw result.error;
}

export async function deleteLexMemory(
  userId: string,
  id: string
) {
  const result = await supabase.from('lex_memories')
    .delete()
    .eq('user_id', userId)
    .eq('id', id)
    .select('id').single();

  if (result.error) throw result.error;
}

export async function getLexMemoryContext(
  userId: string,
  query: string,
  projectId: string | null = null
) {
  const settings = await supabase
    .from('lex_user_settings')
    .select('preferences')
    .eq('user_id', userId)
    .maybeSingle();

  if (settings.error) throw settings.error;

  if (settings.data?.preferences?.memoryEnabled === false) {
    return {
      enabled: false,
      total: 0,
      selected: [],
      partial: false
    };
  }

  if(projectId){
    const project=await supabase
      .from('lex_projects')
      .select('memory_enabled,archived')
      .eq('user_id',userId)
      .eq('id',projectId)
      .single();

    if(project.error)throw project.error;

    if(!project.data.memory_enabled || project.data.archived){
      return {
        enabled:false,
        total:0,
        selected:[],
        partial:false
      };
    }
  }

  const allMemories = (
    await loadLexMemories(userId,projectId,true)
  )
    .filter(m => m.active && m.confirmed);

  const sensitive = /senha|password|api.?key|token|cpf|telefone|endereco|diagnostico|medicamento|saude|sexual|religiao|politic|cartao|conta bancaria|peso|\d{8,}|@|gsk_|AIza/i;

  const memories = allMemories.filter(m =>
    !sensitive.test(
      m.content.normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    )
  );

  const normalize = (s: string) =>
    s.normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  const stopWords = new Set([
    'para','sobre','como','qual','quais','quando',
    'essa','esse','isso','aquilo','minhas','meus',
    'voce','pode','quero','explique','fazer',
    'tenho','estou','muito','tambem','agora'
  ]);

  const terms = [...new Set(
    normalize(query)
      .split(/\W+/)
      .filter(t => t.length > 3 && !stopWords.has(t))
  )];

  const score = (m: LexMemory) => {
    const subject = normalize(m.subject ?? '');
    const content = normalize(m.content);

    return terms.reduce((n,t) =>
      n +
      Number(content.includes(t)) +
      Number(subject.includes(t)) * 3,
      0
    );
  };

  const academicRequest =
    /estud|questao|questoes|concurso|prova|revis|simulado|direito|materia|explicac|edital|aprend/.test(
      normalize(query)
    );

  const relevant = memories.filter(m =>
    score(m) > 0 ||
    (
      academicRequest &&
      !m.subject &&
      (m.category === 'preference' || m.category === 'strategy')
    )
  );

  relevant.sort((a,b) =>
    score(b) - score(a) ||
    Date.parse(b.updated_at) - Date.parse(a.updated_at)
  );

  const selected: {
    category: MemoryCategory;
    subject: string | null;
    content: string;
  }[] = [];

  for (const m of relevant.slice(0, 30)) {
    const next = {
      category: m.category,
      subject: m.subject,
      content: m.content
    };

    if (JSON.stringify([...selected, next]).length > 8000) {
      continue;
    }

    selected.push(next);
  }

  return {
    enabled: true,
    total: allMemories.length,
    selected,
    partial: selected.length < allMemories.length
  };
}