import {
  listRemoteImportDrafts,
  pullRemoteImportDraft,
  pushRemoteImportDraft,
  archiveRemoteImportDraft
} from './adminDraftRemoteService';
// BATCH_DRAFT_STORAGE_V1

import type {
  ParsedBatchQuestion,
} from './questionBatchImportService';

const DATABASE_NAME = 'decorei-lei-drafts';
const DATABASE_VERSION = 1;
const STORE_NAME = 'question-import-drafts';

export interface BatchDraftForm {
  fullManualQuestionText: string;
  statement: string;
  optionsText: string;
  correctAnswer: string;
  explanation: string;
  articlesAndThemes: string;
  bancaAndYear: string;
  selectedSubjectId: string;
}

export interface BatchDraft {
  sourcePdf?: Blob | null;
  version: 1;
  userId: string;
  fileName: string;
  queue: ParsedBatchQuestion[];
  index: number;
  form: BatchDraftForm;
  updatedAt: string;
}

function requireUserId(userId: string): void {
  if (typeof userId !== 'string' || !userId.trim()) {
    throw new Error('Conta não identificada.');
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Armazenamento local indisponível.'));
      return;
    }

    const request = indexedDB.open(
      DATABASE_NAME,
      DATABASE_VERSION
    );

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, {
          keyPath: 'userId',
        });
      }
    };

    request.onsuccess = () => {
      const database = request.result;

      database.onversionchange = () => {
        database.close();
      };

      resolve(database);
    };

    request.onerror = () => {
      reject(
        request.error ??
        new Error('Falha ao abrir o armazenamento.')
      );
    };

    request.onblocked = () => {
      reject(
        new Error('Armazenamento bloqueado por outra aba.')
      );
    };
  });
}

function isValidDraft(
  value: unknown,
  userId: string
): value is BatchDraft {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const draft = value as Partial<BatchDraft>;

  if (
    draft.version !== 1 ||
    draft.userId !== userId ||
    typeof draft.fileName !== 'string' ||
    typeof draft.updatedAt !== 'string' ||
    !Number.isFinite(Date.parse(draft.updatedAt)) ||
    !Array.isArray(draft.queue) ||
    draft.queue.length === 0 ||
    typeof draft.index !== 'number' ||
    !Number.isInteger(draft.index) ||
    draft.index < 0 ||
    draft.index >= draft.queue.length ||
    !draft.form ||
    typeof draft.form !== 'object'
  ) {
    return false;
  }

  const formKeys: (keyof BatchDraftForm)[] = [
    'fullManualQuestionText',
    'statement',
    'optionsText',
    'correctAnswer',
    'explanation',
    'articlesAndThemes',
    'bancaAndYear',
    'selectedSubjectId',
  ];

  const form = draft.form;

  if (
    !formKeys.every(key => typeof form[key] === 'string')
  ) {
    return false;
  }

  return draft.queue.every(item =>
    item &&
    typeof item.statement === 'string' &&
    Array.isArray(item.options) &&
    item.options.every(option => typeof option === 'string') &&
    Number.isInteger(item.correctIndex) &&
    typeof item.subjectId === 'string' &&
    typeof item.subjectName === 'string' &&
    typeof item.article === 'string' &&
    typeof item.subtheme === 'string' &&
    typeof item.explanation === 'string'
  );
}

async function loadBatchDraftLocal(
  userId: string
): Promise<BatchDraft | null> {
  requireUserId(userId);

  const database = await openDatabase();

  try {
    return await new Promise<BatchDraft | null>(
      (resolve, reject) => {
        const transaction = database.transaction(
          STORE_NAME,
          'readonly'
        );

        const request = transaction
          .objectStore(STORE_NAME)
          .get(userId);

        let result: unknown;

        request.onsuccess = () => {
          result = request.result;
        };

        transaction.oncomplete = () => {
          if (result === undefined) {
            resolve(null);
            return;
          }

          if (!isValidDraft(result, userId)) {
            reject(
              new Error('Rascunho inválido ou incompatível.')
            );
            return;
          }

          resolve(result);
        };

        transaction.onerror = () => {
          reject(
            transaction.error ??
            new Error('Falha ao recuperar rascunho.')
          );
        };

        transaction.onabort = () => {
          reject(
            transaction.error ??
            new Error('Recuperação interrompida.')
          );
        };
      }
    );
  } finally {
    database.close();
  }
}

async function saveBatchDraftLocal(
  draft: BatchDraft
): Promise<void> {
  requireUserId(draft.userId);

  if (!isValidDraft(draft, draft.userId)) {
    throw new Error('Rascunho inválido para salvamento.');
  }

  const database = await openDatabase();

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(
        STORE_NAME,
        'readwrite'
      );

      transaction.objectStore(STORE_NAME).put({
        ...draft,
        updatedAt: new Date().toISOString(),
      });

      transaction.oncomplete = () => resolve();

      transaction.onerror = () => {
        reject(
          transaction.error ??
          new Error('Falha ao salvar rascunho.')
        );
      };

      transaction.onabort = () => {
        reject(
          transaction.error ??
          new Error('Salvamento interrompido.')
        );
      };
    });
  } finally {
    database.close();
  }
}

async function deleteBatchDraftLocal(
  userId: string
): Promise<void> {
  requireUserId(userId);

  const database = await openDatabase();

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(
        STORE_NAME,
        'readwrite'
      );

      transaction.objectStore(STORE_NAME).delete(userId);

      transaction.oncomplete = () => resolve();

      transaction.onerror = () => {
        reject(
          transaction.error ??
          new Error('Falha ao excluir rascunho.')
        );
      };

      transaction.onabort = () => {
        reject(
          transaction.error ??
          new Error('Exclusão interrompida.')
        );
      };
    });
  } finally {
    database.close();
  }
}

// ADM12_DRAFT_INTEGRATION

const remoteOperations = new Map<string,Promise<void>>();

function reportRemoteDraftError(error: unknown) {
  const message = error instanceof Error
    ? error.message
    : String(error);

  window.dispatchEvent(
    new CustomEvent('decorei:adm12-status',{
      detail:'Cópia local preservada. ' + message
    })
  );

  console.warn('[ADM12]',message);
}

function enqueueRemoteDraft(
  userId: string,
  operation: () => Promise<void>
) {
  const previous =
    remoteOperations.get(userId) || Promise.resolve();

  const next = previous
    .catch(() => undefined)
    .then(operation);

  remoteOperations.set(userId,next);

  void next.catch(reportRemoteDraftError);

  return next;
}

export async function loadBatchDraft(
  userId: string
): Promise<BatchDraft | null> {
  registerDraftRetry(userId);

  const local = await loadBatchDraftLocal(userId);

  if (local && navigator.onLine) {
    void flushPendingDraft(userId).catch(reportRemoteDraftError);
  }

  // Local edits always have priority over automatic download.
  if (local) return local;

  try {
    const drafts = await listRemoteImportDrafts(userId);

    if (!drafts.length) return null;

    // Multiple drafts require explicit selection.
    if (drafts.length > 1) return null;

    const remote = await pullRemoteImportDraft(
      userId,drafts[0].draft_id
    );

    if (!isValidDraft(remote,userId)) {
      throw new Error('Rascunho remoto invalido.');
    }

    await saveBatchDraftLocal(remote);

    return remote;

  } catch (error) {
    reportRemoteDraftError(error);
    return null;
  }
}

export async function saveBatchDraft(
  draft: BatchDraft
): Promise<void> {
  // Local save remains independent of network availability.
  await saveBatchDraftLocal(draft);

  registerDraftRetry(draft.userId);

  localStorage.setItem(
    pendingDraftKey(draft.userId),
    draft.updatedAt
  );

  if (navigator.onLine) {
    void flushPendingDraft(draft.userId)
      .catch(reportRemoteDraftError);
  }
}

export async function deleteBatchDraft(
  userId: string
): Promise<void> {
  // Archive remotely before deleting the local active copy.
  await enqueueRemoteDraft(
    userId,
    () => archiveRemoteImportDraft(userId)
  );

  await deleteBatchDraftLocal(userId);
  localStorage.removeItem(pendingDraftKey(userId));
}

export async function recoverSelectedRemoteDraft(
  userId: string,
  draftId: string
) {
  const existing = await loadBatchDraftLocal(userId);

  if (existing) {
    throw new Error(
      'Existe um rascunho local ativo. Conclua ou arquive ' +
      'o rascunho antes de carregar outro.'
    );
  }

  const remote = await pullRemoteImportDraft(userId,draftId);

  if (!isValidDraft(remote,userId)) {
    throw new Error('Rascunho remoto invalido.');
  }

  await saveBatchDraftLocal(remote);

  return remote;
}

// ADM12A_RETRY_QUEUE

function pendingDraftKey(userId: string) {
  return 'decorei:adm12a:pending:' + userId;
}

const retryUsers = new Set<string>();

async function flushPendingDraft(userId: string) {
  if (!navigator.onLine) return;

  if (!localStorage.getItem(pendingDraftKey(userId))) {
    return;
  }

  await enqueueRemoteDraft(userId,async () => {
    const current = await loadBatchDraftLocal(userId);

    if (!current) return;

    await pushRemoteImportDraft(current);

    const latest = await loadBatchDraftLocal(userId);

    if (latest?.updatedAt === current.updatedAt) {
      localStorage.removeItem(pendingDraftKey(userId));
    }
  });
}

function registerDraftRetry(userId: string) {
  retryUsers.add(userId);
}

window.addEventListener('online',() => {
  for (const userId of retryUsers) {
    void flushPendingDraft(userId).catch(reportRemoteDraftError);
  }
});
