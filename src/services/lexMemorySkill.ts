// LEX_D_FINAL_V1
import { uiConfirm } from '../components/ui/dialogs';
import { supabase } from './supabaseClient';
import {
  loadLexMemories,
  saveLexMemory,
  deleteLexMemory
} from './lexMemoryService';

import type { MemoryCategory } from './lexMemoryService';

const normalize = (text: string) =>
  text.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export async function getAutomaticMemory(userId: string, projectId: string | null = null) {
  if (projectId) {
    const project = await supabase.from('lex_projects').select('memory_enabled,archived').eq('id',projectId).eq('user_id',userId).single();
    if (project.error) throw project.error;
    if (!project.data.memory_enabled || project.data.archived) return false;
  }
  const result = await supabase
    .from('lex_user_settings')
    .select('preferences')
    .eq('user_id', userId)
    .maybeSingle();

  if (result.error) throw result.error;

  return result.data?.preferences?.memoryEnabled !== false
    && result.data?.preferences?.automaticMemory === true;
}

export async function setAutomaticMemory(
  userId: string,
  enabled: boolean
) {
  const current = await supabase
    .from('lex_user_settings')
    .select('preferences')
    .eq('user_id', userId)
    .maybeSingle();

  if (current.error) throw current.error;

  const result = await supabase
    .from('lex_user_settings')
    .upsert({
      user_id: userId,
      preferences: {
        ...(current.data?.preferences ?? {}),
        automaticMemory: enabled
      },
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id' });

  if (result.error) throw result.error;
}

function academicCategory(text: string): MemoryCategory | null {
  const clean = normalize(text);

  const sensitive =
    /senha|password|token|api.?key|cpf|rg\b|endereco|telefone|diagnostico|medicamento|religiao|sexual|trauma|cartao|conta bancaria|saude|peso|politic/;

  if (sensitive.test(clean)) return null;

  const academic =
    /estud|questoes|questao|concurso|prova|banca|materia|direito|revis|explicac|flashcard|simulado|lei seca|exercici|aprend|portugues|matematica|edital|vunesp|cebraspe|cesgranrio|juridic/;

  if (!academic.test(clean)) return null;

  if (/^(prefiro|gosto de|aprendo melhor|nao gosto de)/.test(clean))
    return 'preference';

  if (/^(meu objetivo|minha meta|estou estudando para|quero passar)/.test(clean))
    return 'goal';

  if (/^(minha estrategia|meu metodo|costumo estudar)/.test(clean))
    return 'strategy';

  if (/^(tenho dificuldade|minha maior dificuldade|minhas dificuldades|costumo errar|sempre confundo|tenho dificuldades)/.test(clean))
    return 'difficulty';

  return null;
}

async function remember(
  userId: string,
  content: string,
  category: MemoryCategory
) {
  const clean = content.trim();

  if (!clean || clean.length > 2000)
    return 'Informe uma memória de até 2000 caracteres.';

  const memories = await loadLexMemories(userId);

  const duplicate = memories.find(
    item => compareMemory(item.content, clean) === 'duplicate'
  );

  const conflict = memories.find(
    item =>
      item.active &&
      item.confirmed &&
      item.category === category &&
      compareMemory(item.content, clean) === 'possible_conflict'
  );

  if (conflict && !duplicate) {
    const accepted = await uiConfirm(
      'Possivel conflito com uma memoria existente:\n\n' +
      conflict.content +
      '\n\nNova informacao:\n\n' +
      clean +
      '\n\nDeseja registrar a nova informacao sem excluir a anterior?'
    );

    if (!accepted) {
      return 'Registro cancelado. A memoria anterior foi preservada.';
    }
  }

  if (duplicate) {
    return duplicate.active
      ? 'Essa informação já está na memória.'
      : 'Essa informação existe, mas está desativada. Você pode reativá-la nas configurações.';
  }

  await saveLexMemory(userId, clean, category, '');

  return 'Informação registrada na memória.';
}

export async function executeMemorySkill(
  userId: string,
  text: string
): Promise<string | null> {
  const clean = normalize(text);

  if (/^(lex[,:\s]+)?(ative|ativar|habilite|habilitar) (a )?memoria permanente[.!]?$/.test(clean)) {
    await setLexMemoryEnabled(userId, true);
    return 'Memoria permanente ativada. Os registros existentes voltaram a ficar disponiveis para contextualizacao.';
  }

  if (/^(lex[,:\s]+)?(desative|desativar|desabilite|desabilitar) (a )?memoria permanente[.!]?$/.test(clean)) {
    await setLexMemoryEnabled(userId, false);
    return 'Memoria permanente desativada. Os registros foram preservados. O historico das conversas nao foi excluido.';
  }

  if (/^(lex[,:\s]+)?(ative|ativar|habilite|habilitar) (a )?memoria automatica[.!]?$/.test(clean)) {
    if (!(await getLexMemoryEnabled(userId))) {
      return 'Ative primeiro a memoria permanente.';
    }
    await setAutomaticMemory(userId, true);
    return 'Memória automática ativada para preferências, objetivos e estratégias acadêmicas.';
  }

  if (/^(lex[,:\s]+)?(desative|desativar|desabilite|desabilitar) (a )?memoria automatica[.!]?$/.test(clean)) {
    await setAutomaticMemory(userId, false);
    return 'Memória automática desativada. As memórias existentes continuam disponíveis nas configurações.';
  }

  if (/^(lex[,:\s]+)?(o que voce sabe sobre mim|o que voce lembra de mim|mostre minhas memorias|liste minhas memorias|quais sao minhas memorias)[?!.]?$/.test(clean)) {
    const memories = await loadLexMemories(userId);
    const active = memories.filter(m => m.active && m.confirmed);

    if (!active.length)
      return 'Ainda não tenho memórias ativas registradas.';

    return '### Memórias registradas\n\n' +
      active.map((m, i) =>
        `${i + 1}. ${m.content}`
      ).join('\n\n');
  }

  const explicit = text.match(
    /^(?:LEX[,:\s]+)?(?:lembre-se de que|lembre-se de|memorize|guarde na memória|registre na memória)\s+(.+)$/is
  );

  if (explicit) {
    const content = explicit[1].trim();
    const category = academicCategory(content);

    if (!category) {
      return 'Para proteger sua privacidade, registre somente preferências, objetivos ou estratégias acadêmicas. Você também pode revisar o conteúdo nas configurações.';
    }

    return remember(userId, content, category);
  }

  const forget = text.match(
    /^(?:LEX[,:\s]+)?(?:esqueça|exclua da memória|apague da memória)\s+(.+)$/is
  );

  if (forget) {
    const target = normalize(forget[1]).replace(/[.!?]+$/, '');

    if (/^(tudo|todas|todas as memorias|essa informacao|isso)$/.test(target)) {
      return 'Abra a engrenagem de configurações para selecionar exatamente quais memórias deseja excluir.';
    }

    const memories = await loadLexMemories(userId);

    const matches = memories.filter(m =>
      normalize(m.content).replace(/[.!?]+$/, '') === target
    );

    if (matches.length !== 1) {
      return 'Não identifiquei uma memória única com esse texto. Consulte suas memórias ou use as configurações para selecionar a informação correta.';
    }

    if (!await uiConfirm('Excluir esta memória?\n\n' + matches[0].content)) {
      return 'Exclusão cancelada.';
    }

    await deleteLexMemory(userId, matches[0].id);
    return 'Memória excluída. O histórico das conversas não foi alterado.';
  }

  return null;
}

// LEX_MEMORY_INTELLIGENCE_V1

function comparable(text: string) {
  return normalize(text)
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractPreference(text: string): {
  content: string;
  category: MemoryCategory;
} | null {
  const clean = text.trim();

  if (!clean || clean.length > 350) return null;
  if (/[?\r\n]/.test(clean)) return null;

  if (/\d{8,}|@|https?:\/\/|gsk_|AIza/i.test(clean)) {
    return null;
  }

  const direct = academicCategory(clean);

  if (direct) {
    return { content: clean, category: direct };
  }

  const n = normalize(clean);

  if (/senha|password|token|cpf|endereco|telefone|diagnostico|medicamento|religiao|sexual|trauma|cartao|saude|peso|politic/.test(n)) {
    return null;
  }

  if (/^(nas minhas revisoes|nos meus estudos|nas explicacoes|quando eu estudar|quando eu responder)/.test(n)
      && /prefiro|aprendo melhor|gostaria|quero que/.test(n)) {
    return { content: clean, category: 'preference' };
  }

  if (/^(estudo melhor|consigo estudar melhor|tenho o habito de estudar)/.test(n)) {
    return { content: clean, category: 'strategy' };
  }

  return null;
}

// LEX_MEMORY_CONSOLIDATION_V1

const memoryStopWords = new Set([
  'que','com','para','uma','umas','uns','dos','das',
  'por','nos','nas','aos','mais','muito','minha',
  'meu','meus','minhas','quando','sobre','isso',
  'essa','esse','das','dos','tambem','como'
]);

function memoryTokens(text: string) {
  return new Set(
    comparable(text)
      .split(/\s+/)
      .filter(word =>
        word.length >= 3 &&
        !memoryStopWords.has(word)
      )
  );
}

function memorySimilarity(a: string, b: string) {
  const left = memoryTokens(a);
  const right = memoryTokens(b);

  if (!left.size || !right.size) return 0;

  let common = 0;

  for (const token of left) {
    if (right.has(token)) common++;
  }

  const union = new Set([...left,...right]).size;

  return common / union;
}

function memoryPolarity(text: string) {
  const n = normalize(text);

  if (/\b(nao|nunca|deixei|parei|evito|detesto|dispenso)\b/.test(n)) {
    return 'negative';
  }

  return 'positive';
}

function compareMemory(
  current: string,
  candidate: string
): 'duplicate' | 'possible_conflict' | 'distinct' {
  if (comparable(current) === comparable(candidate)) {
    return 'duplicate';
  }

  const similarity = memorySimilarity(current,candidate);

  const currentPolarity = memoryPolarity(current);
  const candidatePolarity = memoryPolarity(candidate);

  if (
    similarity >= 0.45 &&
    currentPolarity !== candidatePolarity
  ) {
    return 'possible_conflict';
  }

  if (similarity >= 0.55 &&
      memoryPolarity(current) !== memoryPolarity(candidate)) {
    return 'possible_conflict';
  }

  const hasChange =
    /\b(agora|atualmente|mudei|antes|passei|deixei|nao mais)\b/
      .test(normalize(candidate));

  if (hasChange && similarity >= 0.55) {
    return 'possible_conflict';
  }

  if (similarity >= 0.88 &&
      memoryTokens(current).size >= 5 &&
      memoryTokens(candidate).size >= 5) {
    return 'duplicate';
  }

  return 'distinct';
}

async function consolidateAutomaticMemory(
  userId: string,
  content: string,
  category: MemoryCategory,
  projectId: string | null = null
) {
  if (!(await getAutomaticMemory(userId, projectId))) {
    return false;
  }

  const memories = await loadLexMemories(userId, projectId);

  for (const memory of memories) {
    const comparison = compareMemory(
      memory.content,
      content
    );

    if (comparison === 'duplicate') {
      // Never recreate a disabled memory automatically.
      return false;
    }

    if (
      comparison === 'possible_conflict' &&
      memory.category === category
    ) {
      // Preserve the previous record.
      // Ambiguous changes require user confirmation.
      return false;
    }
  }

  if (!(await getAutomaticMemory(userId, projectId))) {
    return false;
  }

  await saveLexMemory(
    userId,
    content,
    category,
    '',
    undefined,
    'automatic', projectId
  );

  return true;
}

export async function observeAcademicMemory(
  userId: string,
  text: string,
  projectId: string | null = null
) {
  const candidate = extractPreference(text);

  if (!candidate) return;

  await consolidateAutomaticMemory(
    userId,
    candidate.content,
    candidate.category, projectId
  );
}
// LEX_SEMANTIC_OBSERVER_V1

export async function observeSemanticMemory(
  userId: string,
  text: string,
  candidates: {
    category: 'preference' | 'goal' | 'strategy';
    content: string;
    evidence: string;
    confidence: 'high';
  }[],
  projectId: string | null = null
) {
  if (!candidates.length) return;
  if (!(await getAutomaticMemory(userId, projectId))) return;

  if (text.length > 500 || /[\r\n?]/.test(text)) return;

  const sensitive =
    /senha|password|token|api.?key|cpf|rg\b|endereco|telefone|diagnostico|medicamento|religiao|sexual|trauma|cartao|conta bancaria|saude|peso|politic|\d{8,}|@/;

  if (sensitive.test(normalize(text))) return;

  const academic =
    /estud|questao|questoes|concurso|prova|banca|materia|direito|revis|explicac|flashcard|simulado|lei seca|exercici|aprend|edital|vunesp|cebraspe|cesgranrio|juridic/;

  if (!academic.test(normalize(text))) return;

  // Require an explicit first-person academic declaration.
  const declaration =
    /\b(prefiro|gosto|aprendo|costumo|meu|minha|estudo|quero|funciona para mim|para mim|me ajuda|me ajudam|tenho facilidade|tenho dificuldade)\b/;

  if (!declaration.test(normalize(text))) return;

  

  for (const candidate of candidates.slice(0,2)) {
    if (candidate.confidence !== 'high') continue;
    if (!text.includes(candidate.evidence)) continue;
    if (sensitive.test(normalize(candidate.content))) continue;

    // Store the original evidence, not an inferred personal fact.
    const content = candidate.evidence.trim();

    if (!declaration.test(normalize(content))) continue;

    await consolidateAutomaticMemory(
      userId,
      content,
      candidate.category, projectId
    );
  }
}

// LEX_C_FINAL_V1

export async function getLexMemoryEnabled(
  userId: string
): Promise<boolean> {
  const result = await supabase
    .from('lex_user_settings')
    .select('preferences')
    .eq('user_id', userId)
    .maybeSingle();

  if (result.error) throw result.error;

  return result.data?.preferences?.memoryEnabled !== false;
}

export async function setLexMemoryEnabled(
  userId: string,
  enabled: boolean
) {
  const current = await supabase
    .from('lex_user_settings')
    .select('preferences')
    .eq('user_id', userId)
    .maybeSingle();

  if (current.error) throw current.error;

  const result = await supabase
    .from('lex_user_settings')
    .upsert({
      user_id: userId,
      preferences: {
        ...(current.data?.preferences ?? {}),
        memoryEnabled: enabled
      },
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id' });

  if (result.error) throw result.error;
}
