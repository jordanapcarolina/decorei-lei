// LAW_IMPORT_DRAFT_V1

import type { DetectedLawArticle } from './lawAiService';

const DB_NAME = 'studium-law-imports';
const STORE_NAME = 'drafts';
const DB_VERSION = 1;

export interface LawImportDraft {
  version: 1;
  userId: string;
  updatedAt: string;
  sourceType: 'pdf' | 'text';
  file: File | null;
  rawText: string;
  subject: string;
  legislation: string;
  articles: DetectedLawArticle[];
  officialSource?: string;
  referenceDate?: string;
  lawVersion?: string;
}

function openDatabase(): Promise<IDBDatabase> {

  return new Promise((resolve, reject) => {

    const request = indexedDB.open(
      DB_NAME,
      DB_VERSION
    );

    request.onupgradeneeded = () => {

      const db = request.result;

      if (!db.objectStoreNames.contains(STORE_NAME)) {

        db.createObjectStore(
          STORE_NAME,
          { keyPath: 'userId' }
        );
      }
    };

    request.onsuccess = () => {

      const db = request.result;

      db.onversionchange = () => db.close();

      resolve(db);
    };

    request.onerror = () =>
      reject(request.error);

    request.onblocked = () =>
      reject(new Error(
        'Armazenamento bloqueado por outra aba.'
      ));
  });
}

function validateUserId(userId: string): void {

  if (!userId.trim()) {
    throw new Error('Usuario nao identificado.');
  }
}

export async function saveLawImportDraft(
  draft: LawImportDraft
): Promise<void> {

  validateUserId(draft.userId);

  if (
    draft.version !== 1 ||
    !Array.isArray(draft.articles) ||
    draft.articles.length === 0
  ) {
    throw new Error('Rascunho de importacao invalido.');
  }

  const db = await openDatabase();

  try {

    await new Promise<void>((resolve, reject) => {

      const transaction = db.transaction(
        STORE_NAME,
        'readwrite'
      );

      transaction.oncomplete = () => resolve();

      transaction.onerror = () =>
        reject(transaction.error);

      transaction.onabort = () =>
        reject(transaction.error);

      transaction.objectStore(STORE_NAME).put({
        ...draft,
        updatedAt: new Date().toISOString()
      });
    });

  } finally {

    db.close();
  }
}

export async function loadLawImportDraft(
  userId: string
): Promise<LawImportDraft | null> {

  validateUserId(userId);

  const db = await openDatabase();

  try {

    return await new Promise((resolve, reject) => {

      const transaction = db.transaction(
        STORE_NAME,
        'readonly'
      );

      const request = transaction
        .objectStore(STORE_NAME)
        .get(userId);

      request.onsuccess = () => {

        const draft = request.result as
          LawImportDraft | undefined;

        if (
          !draft ||
          draft.version !== 1 ||
          draft.userId !== userId ||
          !Array.isArray(draft.articles)
        ) {
          resolve(null);
          return;
        }

        resolve(draft);
      };

      request.onerror = () =>
        reject(request.error);

      transaction.onabort = () =>
        reject(transaction.error);
    });

  } finally {

    db.close();
  }
}

export async function deleteLawImportDraft(
  userId: string
): Promise<void> {

  validateUserId(userId);

  const db = await openDatabase();

  try {

    await new Promise<void>((resolve, reject) => {

      const transaction = db.transaction(
        STORE_NAME,
        'readwrite'
      );

      transaction.oncomplete = () => resolve();

      transaction.onerror = () =>
        reject(transaction.error);

      transaction.onabort = () =>
        reject(transaction.error);

      transaction.objectStore(STORE_NAME)
        .delete(userId);
    });

  } finally {

    db.close();
  }
}

// LAW_IMPORT_DRAFT_ISOLATION_V2

export type LawDraftSource = 'pdf' | 'text';

const ISOLATED_DB_NAME = 'studium-law-imports-isolated';
const ISOLATED_STORE = 'drafts';

function isolatedDraftKey(
  userId: string,
  sourceType: LawDraftSource
): string {
  validateUserId(userId);

  if (sourceType !== 'pdf' && sourceType !== 'text') {
    throw new Error('Metodo de importacao invalido.');
  }

  return JSON.stringify([userId, sourceType]);
}

function openIsolatedDraftDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(ISOLATED_DB_NAME, 1);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(ISOLATED_STORE)) {
        db.createObjectStore(ISOLATED_STORE, {
          keyPath: 'draftKey'
        });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };

    request.onerror = () => reject(request.error);

    request.onblocked = () => reject(
      new Error('Armazenamento bloqueado por outra aba.')
    );
  });
}

interface IsolatedLawDraftRecord {
  draftKey: string;
  userId: string;
  sourceType: LawDraftSource;
  draft: LawImportDraft | null;
}

export async function saveIsolatedLawImportDraft(
  draft: LawImportDraft
): Promise<void> {
  const draftKey = isolatedDraftKey(
    draft.userId,
    draft.sourceType
  );

  if (
    draft.version !== 1 ||
    !Array.isArray(draft.articles)
  ) {
    throw new Error('Rascunho invalido.');
  }

  const db = await openIsolatedDraftDatabase();

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        ISOLATED_STORE,
        'readwrite'
      );

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);

      const record: IsolatedLawDraftRecord = {
        draftKey,
        userId: draft.userId,
        sourceType: draft.sourceType,
        draft: {
          ...draft,
          updatedAt: new Date().toISOString()
        }
      };

      tx.objectStore(ISOLATED_STORE).put(record);
    });
  } finally {
    db.close();
  }
}

export async function loadIsolatedLawImportDraft(
  userId: string,
  sourceType: LawDraftSource
): Promise<LawImportDraft | null> {
  const draftKey = isolatedDraftKey(userId, sourceType);
  const db = await openIsolatedDraftDatabase();

  let record: IsolatedLawDraftRecord | undefined;

  try {
    record = await new Promise<
      IsolatedLawDraftRecord | undefined
    >((resolve, reject) => {
      const tx = db.transaction(
        ISOLATED_STORE,
        'readonly'
      );

      const request = tx
        .objectStore(ISOLATED_STORE)
        .get(draftKey);

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }

  if (record) {
    if (
      record.userId !== userId ||
      record.sourceType !== sourceType
    ) {
      throw new Error('Identidade do rascunho invalida.');
    }

    if (
      record.draft &&
      (
        record.draft.userId !== userId ||
        record.draft.sourceType !== sourceType ||
        record.draft.version !== 1 ||
        !Array.isArray(record.draft.articles)
      )
    ) {
      throw new Error('Conteudo do rascunho invalido.');
    }

    return record.draft;
  }

  // Compatibilidade com registros anteriores.
  // O registro original permanece intacto.

  const legacy = await loadLawImportDraft(userId);

  if (legacy?.sourceType === sourceType) {
    return legacy;
  }

  return null;
}

export async function discardIsolatedLawImportDraft(
  userId: string,
  sourceType: LawDraftSource
): Promise<void> {
  const draftKey = isolatedDraftKey(userId, sourceType);
  const db = await openIsolatedDraftDatabase();

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        ISOLATED_STORE,
        'readwrite'
      );

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);

      // Impede a recuperacao indevida do registro antigo.
      // Nao modifica o banco legado.

      const record: IsolatedLawDraftRecord = {
        draftKey,
        userId,
        sourceType,
        draft: null
      };

      tx.objectStore(ISOLATED_STORE).put(record);
    });
  } finally {
    db.close();
  }
}
