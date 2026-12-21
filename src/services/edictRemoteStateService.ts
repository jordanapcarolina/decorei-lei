import { supabase } from './supabaseClient';

export type EdictRemoteKind = 'calendar' | 'scores' | 'planning';

export interface EdictRemoteState {
  revision: number;
  baseRevision: number;
  document: Record<string, unknown>;
}

export async function loadEdictRemoteState(
  edictId: string,
  kind: EdictRemoteKind
): Promise<EdictRemoteState | null> {
  const { data: auth, error: authError } =
    await supabase.auth.getUser();

  if (authError || !auth.user) {
    throw new Error('Autenticacao necessaria.');
  }

  const table = kind === 'calendar'
    ? 'edict_calendar_state'
    : 'edict_draft_state';

  let query = supabase
    .from(table)
    .select('*')
    .eq('user_id', auth.user.id)
    .eq('edict_id', edictId);

  if (kind !== 'calendar') {
    query = query.eq('draft_type', kind);
  }

  const { data, error } = await query.maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;

  if (kind === 'planning' && data.document?.schema !== 'session-preferences-v1') throw new Error('Rascunho de planejamento de outro formato: preservado, sincronização interrompida.');
  return {
    revision: Number(data.revision),
    baseRevision: Number(data.base_revision ?? 0),
    document: data.document
  };
}

export async function saveEdictRemoteState(
  edictId: string,
  kind: EdictRemoteKind,
  expectedRevision: number,
  baseRevision: number,
  document: Record<string, unknown>
): Promise<number> {
  const rpc = kind === 'calendar'
    ? 'decorei_save_calendar_state_v1'
    : 'decorei_save_edict_draft_v1';

  const args = kind === 'calendar'
    ? {
        p_edict_id: edictId,
        p_expected_revision: expectedRevision,
        p_document: document
      }
    : {
        p_edict_id: edictId,
        p_draft_type: kind,
        p_expected_revision: expectedRevision,
        p_base_revision: baseRevision,
        p_document: kind === 'planning' ? {...document, schema:'session-preferences-v1'} : document
      };

  const { data, error } = await supabase.rpc(rpc, args);

  if (error) throw new Error(error.message);

  if (data?.conflict) {
    throw new Error(
      'Conflito de versoes. Alteracao local preservada.'
    );
  }

  if (data?.ok !== true) {
    throw new Error('Gravacao remota nao confirmada.');
  }

  return Number(data.revision);
}
import { useEffect, useRef, useState } from 'react';


 // EDT28_CONFLICT_JSON_V1
 function canonicalJson(value: unknown): string {
   if (Array.isArray(value)) {
     return '[' + value.map(canonicalJson).join(',') + ']';
   }

   if (value !== null && typeof value === 'object') {
     const record = value as Record<string, unknown>;

     return '{' + Object.keys(record)
       .sort()
       .map(key =>
         JSON.stringify(key) + ':' + canonicalJson(record[key])
       )
       .join(',') + '}';
   }

   return JSON.stringify(value) ?? 'undefined';
 }

 function sameRemoteDocument(
   left: string | null,
   right: string | null
 ): boolean {
   if (left === right) return true;
   if (left === null || right === null) return false;

   try {
     return canonicalJson(JSON.parse(left)) ===
       canonicalJson(JSON.parse(right));
   } catch {
     return false;
   }
 }
export function useEdictRemoteState(
  edictId: string | undefined,
  kind: EdictRemoteKind,
  localKey: string,
  baseRevision: number,
  enabled: boolean
) {
  const [status, setStatus] = useState('');
  const generation = useRef(0);

  // EDT32_CONFLICT_RESOLUTION_V1
  const [conflict, setConflict] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [restart, setRestart] = useState(0);

  const resolverRef = useRef<
    ((choice: 'local' | 'remote') => Promise<void>) | null
  >(null);

  useEffect(() => {
    if (!edictId || !localKey || !enabled) return;

    const currentGeneration = ++generation.current;

    setConflict(false);
    setResolving(false);
    setStatus('Carregando sincronização...');

    let disposed = false;
    let running = false;
    let initialized = false;
    let blocked = false;
    let revision = 0;
    let lastSaved = '';

    const active = () =>
      !disposed &&
      generation.current === currentGeneration;

    const sync = async () => {
      if (!active() || running || blocked) return;

      running = true;

      try {
        let raw = localStorage.getItem(localKey);

        if (!initialized) {
          const remote = await loadEdictRemoteState(
            edictId,
            kind
          );

          if (!active()) return;

          raw = localStorage.getItem(localKey);
          revision = remote?.revision ?? 0;

          if (remote) {
            if (
              kind === 'scores' &&
              remote.baseRevision !== baseRevision
            ) {
              blocked = true;
              setStatus(
                'Rascunho remoto pertence a outra revisao.'
              );
              return;
            }

            const remoteRaw = JSON.stringify(
              remote.document.value
            );

            // EDT32_REMOTE_RECOVERY_V1
            if (!sameRemoteDocument(raw, remoteRaw)) {

              localStorage.setItem(
                localKey + ':remote-recovery',
                JSON.stringify(remote)
              );

              if (!raw) {
                localStorage.setItem(
                  localKey,
                  remoteRaw
                );

                lastSaved = remoteRaw;
                initialized = true;

                setStatus(
                  'Dados remotos recuperados. ' +
                  'Reabra o edital para carregar os dados.'
                );

                return;
              }

              localStorage.setItem(
                localKey + ':local-recovery',
                raw
              );

              blocked = true;
              setConflict(true);

              setStatus(
                'Conflito entre dispositivos. ' +
                'Ambas as versoes foram preservadas.'
              );

              return;
            }

            lastSaved = remoteRaw;
          }

          initialized = true;
        }

        if (!raw) {
          setStatus('Aguardando dados locais');
          return;
        }

        if (sameRemoteDocument(raw, lastSaved)) {
          setStatus('Sincronizado');
          return;
        }

        const value: unknown = JSON.parse(raw);

        const nextRevision = await saveEdictRemoteState(
          edictId,
          kind,
          revision,
          baseRevision,
          { value }
        );

        if (!active()) return;

        revision = nextRevision;
        lastSaved = raw;

        setStatus('Sincronizado');

      } catch (error) {
        if (!active()) return;

        const message = error instanceof Error
          ? error.message
          : String(error);

        if (message.includes('Conflito')) {
          blocked = true;
          setConflict(true);

          try {
            const local = localStorage.getItem(localKey);

            if (local !== null) {
              localStorage.setItem(
                localKey + ':local-recovery',
                local
              );
            }

            const remote = await loadEdictRemoteState(
              edictId,
              kind
            );

            if (active() && remote) {
              localStorage.setItem(
                localKey + ':remote-recovery',
                JSON.stringify(remote)
              );
            }
          } catch (recoveryError) {
            console.warn(
              'Falha ao recuperar versao concorrente.',
              recoveryError
            );
          }
        }

        setStatus(message);

      } finally {
        running = false;
      }
    };

    resolverRef.current = async choice => {

      if (!active() || running || !blocked) return;

      running = true;
      setResolving(true);

      try {

        const localRaw = localStorage.getItem(localKey);

        const remote = await loadEdictRemoteState(
          edictId,
          kind
        );

        if (!active()) return;

        if (!remote) {
          throw new Error(
            'Versão remota não encontrada.'
          );
        }

        if (
          kind === 'scores' &&
          remote.baseRevision !== baseRevision
        ) {
          throw new Error(
            'As versões pertencem a revisões diferentes.'
          );
        }

        const remoteRaw = JSON.stringify(
          remote.document.value
        );

        if (typeof remoteRaw !== 'string') {
          throw new Error(
            'Documento remoto inválido.'
          );
        }

        // EDT28_CONFLICT_RECHECK_V1: do not resolve a newer remote version silently.
        const reviewed = localStorage.getItem(localKey + ':remote-recovery');
        const reviewedRemote = reviewed ? JSON.parse(reviewed) as EdictRemoteState : null;
        if (!reviewedRemote || reviewedRemote.revision !== remote.revision ||
            !sameRemoteDocument(JSON.stringify(reviewedRemote.document), JSON.stringify(remote.document))) {
          localStorage.setItem(localKey + ':remote-recovery', JSON.stringify(remote));
          if (localRaw !== null) localStorage.setItem(localKey + ':local-recovery', localRaw);
          setStatus('A versao remota mudou. Ambas as versoes foram preservadas. Confira antes de escolher novamente.');
          return;
        }
        if (localStorage.getItem(localKey) !== localRaw) {
          setStatus('A versao local mudou durante a consulta. Escolha novamente.');
          return;
        }

        const backupKey =
          localKey +
          ':conflict-backup:' +
          Date.now();

        localStorage.setItem(
          backupKey,
          JSON.stringify({
            local: localRaw,
            remote,
            savedAt: new Date().toISOString()
          })
        );

        if (choice === 'remote') {

          localStorage.setItem(
            localKey,
            remoteRaw
          );

          revision = remote.revision;
          lastSaved = remoteRaw;
          initialized = true;

          // Mantem bloqueado ate recarregar o React,
          // evitando que um estado antigo sobrescreva
          // a versao recuperada.
          blocked = true;

          setConflict(false);

          setStatus(
            'Versão remota recuperada. ' +
            'Recarregue a página para aplicar.'
          );

          return;
        }

        if (!localRaw) {
          throw new Error(
            'Versão local não encontrada.'
          );
        }

        const localValue: unknown =
          JSON.parse(localRaw);

        const nextRevision =
          await saveEdictRemoteState(
            edictId,
            kind,
            remote.revision,
            baseRevision,
            { value: localValue }
          );

        if (!active()) return;

        revision = nextRevision;
        lastSaved = localRaw;
        initialized = true;
        blocked = false;

        setConflict(false);

        setStatus(
          'Versão deste dispositivo sincronizada.'
        );

      } catch (error) {

        if (!active()) return;

        setStatus(
          error instanceof Error
            ? error.message
            : String(error)
        );

      } finally {

        running = false;

        if (active()) {
          setResolving(false);
        }
      }
    };

    void sync();

    const timer = window.setInterval(() => {
      void sync();
    }, 3000);

    const refresh = () => {
      void sync();
    };

    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);

    return () => {
      disposed = true;
      resolverRef.current = null;
      window.clearInterval(timer);
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
    };

  }, [
    edictId,
    kind,
    localKey,
    baseRevision,
    enabled,
    restart
  ]);

  return {
    status,
    conflict,
    resolving,

    resolve: (choice: 'local' | 'remote') => {
      void resolverRef.current?.(choice);
    },

    retry: () => {
      setRestart(previous => previous + 1);
    }
  };
}