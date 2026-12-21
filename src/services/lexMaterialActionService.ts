// LEX_G_MATERIAL_ACTIONS_V1

import { supabase } from './supabaseClient';
import { uiConfirm } from '../components/ui/dialogs';

type Card = {
  id: string;
  front: string;
  back: string;
  due: number;
  interval: number;
  reviews: number;
  correctReviews: number;
};

type Page = {
  id: string;
  title: string;
  html: string;
  cards?: Card[];
};

type Book = {
  id: string;
  title: string;
  subject: string;
  pages: Page[];
};

type NotebookDocument = {
  books: Book[];
};

type MaterialRequest = {
  title: string;
  subject: string;
  content: string;
  cards?: Array<{front:string;back:string}>;
};

const running = new Set<string>();

function validDocument(value: unknown): value is NotebookDocument {
  if(!value || typeof value !== 'object') return false;

  const doc = value as NotebookDocument;

  return Array.isArray(doc.books) &&
    doc.books.every(b =>
      b &&
      typeof b.id === 'string' &&
      typeof b.title === 'string' &&
      typeof b.subject === 'string' &&
      Array.isArray(b.pages) &&
      b.pages.every(p =>
        p &&
        typeof p.id === 'string' &&
        typeof p.title === 'string' &&
        typeof p.html === 'string' &&
        (p.cards === undefined ||
          (Array.isArray(p.cards) &&
            p.cards.every(c =>
              c &&
              typeof c.id === 'string' &&
              typeof c.front === 'string' &&
              typeof c.back === 'string' &&
              Number.isFinite(c.due) &&
              Number.isFinite(c.interval)
            )
          )
        )
      )
    );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;')
    .replace(/'/g,'&#39;');
}

function normalize(value: string): string {
  return value.trim().replace(/\s+/g,' ')
    .toLocaleLowerCase('pt-BR');
}

async function verifyUser(userId: string) {
  const auth = await supabase.auth.getUser();

  if(auth.error || auth.data.user?.id !== userId) {
    throw new Error('Sessao alterada ou indisponivel.');
  }
}

function ensureCleanLocalCache(userId: string) {
  const raw = localStorage.getItem(
    'decorei:notebooks:v1:' + userId
  );

  if(!raw) return;

  const local = JSON.parse(raw);

  if(local?.pending !== false) {
    throw new Error(
      'Existem alteracoes locais pendentes ou cache invalido. ' +
      'Sincronize os cadernos antes de continuar.'
    );
  }

  if(!validDocument(local.doc)) {
    throw new Error('Cache de cadernos invalido.');
  }
}

export async function saveLexMaterial(
  userId: string,
  request: MaterialRequest,
  isActive: () => boolean
): Promise<string> {

  if(running.has(userId)) {
    throw new Error('Outro material esta sendo processado.');
  }

  running.add(userId);

  try {

    const title = request.title.trim();
    const subject = request.subject.trim();
    const content = request.content.trim();

    if(!title || title.length > 150 ||
       subject.length > 150 ||
       content.length > 60000) {
      throw new Error('Material fora dos limites permitidos.');
    }

    const cards = request.cards ?? [];

    if(cards.length > 30 ||
       cards.some(c =>
         !c.front.trim() ||
         !c.back.trim() ||
         c.front.length > 2000 ||
         c.back.length > 5000
       )) {
      throw new Error('Flashcards fora dos limites permitidos.');
    }

    if(!content && !cards.length) {
      throw new Error('Nenhum material para salvar.');
    }

    const unique = new Set(
      cards.map(c => normalize(c.front)+'\n'+normalize(c.back))
    );

    if(unique.size !== cards.length) {
      throw new Error('Existem flashcards duplicados.');
    }

    await verifyUser(userId);

    if(!isActive()) throw new Error('Operacao encerrada.');

    ensureCleanLocalCache(userId);

    const accepted = await uiConfirm(
      'Criar um novo caderno personalizado?\n\n' +
      'Titulo: '+title+'\n' +
      'Materia: '+(subject || 'Geral')+'\n' +
      'Caracteres da anotacao: '+content.length+'\n' +
      'Flashcards: '+cards.length+'\n\n' +
      'Nenhum caderno existente sera substituido.'
    );

    if(!accepted) return 'Operacao cancelada.';

    if(!isActive()) throw new Error('Operacao encerrada.');

    await verifyUser(userId);
    ensureCleanLocalCache(userId);

    const remote = await supabase
      .from('study_notebooks')
      .select('document,revision')
      .eq('user_id',userId)
      .maybeSingle();

    if(remote.error) throw remote.error;

    const doc = remote.data?.document ?? {books:[]};
    const revision = Number(remote.data?.revision ?? 0);

    if(!validDocument(doc) ||
       !Number.isSafeInteger(revision) ||
       revision < 0) {
      throw new Error('Documento remoto invalido.');
    }

    if(doc.books.some(b => normalize(b.title) === normalize(title))) {
      throw new Error(
        'Ja existe um caderno com esse nome. ' +
        'Escolha outro titulo para evitar duplicidade.'
      );
    }

    const bookId = crypto.randomUUID();

    const book: Book = {
      id: bookId,
      title,
      subject,
      pages: [{
        id: crypto.randomUUID(),
        title: 'Material de estudo',
        html: escapeHtml(content)
          .split(/\r?\n/)
          .map(line => '<p>'+line+'</p>')
          .join(''),
        cards: cards.map(c => ({
          id: crypto.randomUUID(),
          front: c.front.trim(),
          back: c.back.trim(),
          due: 0,
          interval: 0,
          reviews: 0,
          correctReviews: 0
        }))
      }]
    };

    const next = {
      ...doc,
      books: [...doc.books,book]
    };

    if(new Blob([JSON.stringify(next)]).size > 1800000) {
      throw new Error('Limite preventivo do documento atingido.');
    }

    await verifyUser(userId);

    if(!isActive()) throw new Error('Operacao encerrada.');

    ensureCleanLocalCache(userId);

    const saved = await supabase.rpc(
      'decorei_save_notebooks_v1',
      {
        p_expected_revision: revision,
        p_document: next
      }
    );

    if(saved.error) {
      throw new Error(
        'Resultado da gravacao incerto. Confira os cadernos ' +
        'antes de repetir a operacao.'
      );
    }

    if(saved.data?.conflict) {
      throw new Error(
        'Conflito de revisao. Nenhuma repeticao automatica.'
      );
    }

    if(saved.data?.ok !== true) {
      throw new Error('Gravacao nao confirmada.');
    }

    await verifyUser(userId);

    const check = await supabase
      .from('study_notebooks')
      .select('document,revision')
      .eq('user_id',userId)
      .maybeSingle();

    if(check.error ||
       !validDocument(check.data?.document) ||
       !check.data.document.books.some(b => b.id === bookId)) {
      throw new Error(
        'Gravacao retornou sucesso, mas a verificacao falhou. ' +
        'Confira os cadernos antes de repetir.'
      );
    }

    return 'Caderno criado e verificado: '+title+
      '. Flashcards adicionados: '+cards.length+'.';

  } finally {
    running.delete(userId);
  }
}

export function parseLexMaterialCommand(
  text: string
): MaterialRequest | null {

  // LEX_G_NATURAL_COMMAND_V1: explicit user-supplied material only.
  const natural = text.match(/^(?:lex[, :]+)?(?:crie|criar|salve|salvar)\s+(?:um\s+)?caderno\s+([^|\n]+)\|([^|\n]*)\|([\s\S]+)$/i);
  if(natural) return {title:natural[1].trim(),subject:natural[2].trim(),content:natural[3].trim()};
  const match = text.match(
    /^\/caderno\s+([^|\n]+)\|([^|\n]*)\|([\s\S]+)$/i
  );

  if(match) {
    return {
      title: match[1].trim(),
      subject: match[2].trim(),
      content: match[3].trim()
    };
  }

  const flash = text.match(
    /^\/flashcards\s+([^|\n]+)\|([^|\n]*)\|([\s\S]+)$/i
  );

  if(!flash) return null;

  const cards = flash[3].split(/\r?\n/)
    .filter(line => line.trim())
    .map(line => {
      const parts = line.split('=>');

      if(parts.length !== 2) {
        throw new Error(
          'Use uma pergunta => resposta por linha.'
        );
      }

      return {
        front: parts[0].trim(),
        back: parts[1].trim()
      };
    });

  return {
    title: flash[1].trim(),
    subject: flash[2].trim(),
    content: '',
    cards
  };
}