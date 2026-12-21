import { uiConfirm } from './ui/dialogs';
import {
  getAutomaticMemory,
  setAutomaticMemory,
  getLexMemoryEnabled,
  setLexMemoryEnabled
} from '../services/lexMemorySkill';

// LEX_C_FINAL_V1
import { useEffect, useRef, useState } from 'react';
import {
  loadLexMemories,
  saveLexMemory,
  toggleLexMemory,
  deleteLexMemory
} from '../services/lexMemoryService';

import type {
  LexMemory,
  MemoryCategory
} from '../services/lexMemoryService';

const categories: Record<MemoryCategory, string> = {
  academic: 'Conhecimento acadêmico',
  preference: 'Preferência de estudo',
  difficulty: 'Dificuldade',
  strategy: 'Estratégia',
  goal: 'Objetivo',
  summary: 'Resumo'
};

// LEX_D_FINAL_V1
export function LexMemoryPanel({
  userId,
  projectId = null,
  onClose
}: {
  userId: string;
  projectId?: string | null;
  onClose: () => void;
}) {
  const [items, setItems] = useState<LexMemory[]>([]);
  const [content, setContent] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] =
    useState<MemoryCategory>('preference');
  const [editing, setEditing] = useState('');
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const lock = useRef(false);
  const [automatic, setAutomatic] = useState(false);
  const [memoryEnabled, setMemoryEnabled] = useState(false);
  const [settingBusy, setSettingBusy] = useState(true);

  useEffect(() => {
    let active = true;

    Promise.all([
      getAutomaticMemory(userId),
      getLexMemoryEnabled(userId)
    ])
      .then(([automaticValue, enabledValue]) => {
        if (active) {
          setAutomatic(automaticValue);
          setMemoryEnabled(enabledValue);
        }
      })
      .catch(e => {
        if (active) setError(String(e?.message ?? e));
      })
      .finally(() => {
        if (active) setSettingBusy(false);
      });

    return () => { active = false; };
  }, [userId,projectId]);

  useEffect(() => {
    let active = true;

    loadLexMemories(userId,projectId)
      .then(rows => { if (active) setItems(rows); })
      .catch(e => {
        if (active) setError(String(e?.message ?? e));
      })
      .finally(() => {
        if (active) setBusy(false);
      });

    return () => { active = false; };
  }, [userId,projectId]);

  function reset() {
    setEditing('');
    setContent('');
    setSubject('');
    setCategory('preference');
  }

  async function run(fn: () => Promise<void>) {
    if (lock.current || busy) return;
    lock.current = true;
    setBusy(true);
    setError('');

    try {
      await fn();
      setItems(await loadLexMemories(userId,projectId));
    } catch (e) {
      setError(
        String((e as { message?: string })?.message ?? e)
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-3"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Configurações da LEX"
        className="w-full max-w-3xl max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-700 bg-[#151f2c] p-4 sm:p-6 space-y-4 text-slate-100"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">
            Configurações da LEX
          </h2>
          <button
            type="button"
            className="ds-primary"
            disabled={busy}
            onClick={onClose}
          >
            Fechar
          </button>
        </div>

        <p className="text-sm text-slate-300">
          Memórias ativas e confirmadas podem ser enviadas
          aos provedores de IA para personalizar respostas.
          Não inclua senhas ou informações sensíveis.
        </p>

        {error && <p role="alert" className="text-rose-300">{error}</p>}

        <div className="space-y-3 border-b border-slate-700 pb-4">
          <h3 className="font-semibold">LEX Memória</h3>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={memoryEnabled}
              disabled={settingBusy || busy}
              className="mt-1"
              onChange={async e => {
                const enabled = e.target.checked;
                setSettingBusy(true);
                setError('');

                try {
                  await setLexMemoryEnabled(userId, enabled);
                  setMemoryEnabled(enabled);
                  setAutomatic(await getAutomaticMemory(userId));
                } catch (err) {
                  setError(String(
                    (err as {message?:string})?.message ?? err
                  ));
                } finally {
                  setSettingBusy(false);
                }
              }}
            />
            <div>
              <strong>Utilizar memória permanente</strong>
              <p className="text-sm text-slate-300">
                Personalizar respostas com memórias registradas.
                Desativar esta opção não exclui os registros
                nem o histórico das conversas.
              </p>
            </div>
          </label>

          {!memoryEnabled && (
            <p className="text-sm text-slate-300">
              Memória permanente desativada.
              Você ainda pode gerenciar os registros existentes.
            </p>
          )}

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={automatic}
              disabled={settingBusy || busy || !memoryEnabled}
              onChange={async e => {
                const enabled = e.target.checked;
                setSettingBusy(true);
                setError('');

                try {
                  await setAutomaticMemory(userId, enabled);
                  setAutomatic(enabled);
                } catch (err) {
                  setError(String(
                    (err as {message?:string})?.message ?? err
                  ));
                } finally {
                  setSettingBusy(false);
                }
              }}
              className="mt-1"
            />

            <div>
              <strong>Memória automática</strong>
              <p className="text-sm text-slate-300">
                Registrar preferências, objetivos e estratégias
                acadêmicas expressas nas conversas.
              </p>
            </div>
          </label>

          <p className="text-sm text-slate-300">
            Você também pode pedir diretamente à LEX
            para lembrar, consultar ou excluir informações.
          </p>
        </div>

        <form
          className="space-y-3"
          onSubmit={e => {
            e.preventDefault();
            void run(async () => {
              await saveLexMemory(userId,content,category,subject,editing||undefined,'manual',projectId);
              reset();
            });
          }}
        >
          <h3 className="font-semibold">
            {editing ? 'Editar memória' : 'Nova memória'}
          </h3>

          <div className="grid gap-3 sm:grid-cols-2">
            <select
              aria-label="Categoria"
              value={category}
              disabled={busy}
              onChange={e =>
                setCategory(e.target.value as MemoryCategory)
              }
              className="w-full rounded-lg bg-slate-900 border border-slate-700 p-3"
            >
              {Object.entries(categories).map(([key,label]) =>
                <option key={key} value={key}>{label}</option>
              )}
            </select>

            <input
              aria-label="Matéria opcional"
              placeholder="Matéria (opcional)"
              value={subject}
              maxLength={150}
              disabled={busy}
              onChange={e => setSubject(e.target.value)}
              className="w-full rounded-lg bg-slate-900 border border-slate-700 p-3"
            />
          </div>

          <textarea
            aria-label="Conteúdo da memória"
            value={content}
            disabled={busy}
            maxLength={2000}
            rows={4}
            onChange={e => setContent(e.target.value)}
            placeholder="O que a LEX deve lembrar?"
            className="w-full rounded-lg bg-slate-900 border border-slate-700 p-3"
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className="ds-primary"
              disabled={busy || !content.trim()}
            >
              {editing ? 'Salvar alteração' : 'Salvar memória'}
            </button>

            {editing && (
              <button type="button" disabled={busy} onClick={reset}>
                Cancelar edição
              </button>
            )}
          </div>
        </form>

        <input
          aria-label="Buscar memórias"
          placeholder="Buscar memórias..."
          value={filter}
          onChange={e => setFilter(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-slate-700 p-3"
        />

        <p className="text-sm text-slate-300">
          {items.length} memórias cadastradas ·
          {' '}{items.filter(m => m.active && m.confirmed).length} ativas
        </p>

        {busy && <p role="status">Sincronizando...</p>}

        {items.filter(m =>
          `${m.content} ${m.subject ?? ''} ${categories[m.category]}`
            .toLowerCase().includes(filter.toLowerCase())
        ).map(m => (
          <article
            key={m.id}
            className="rounded-lg border border-slate-700 bg-[#192330] p-4 space-y-3"
          >
            <div className="flex flex-wrap justify-between gap-2">
              <strong>{categories[m.category]}</strong>
              <span className="text-sm text-slate-300">
                {!m.confirmed ? 'Não confirmada' :
                  m.active ? 'Ativa' : 'Desativada'}
              </span>
            </div>

            {m.subject && <p className="text-sm">{m.subject}</p>}

            <p className="whitespace-pre-wrap break-words">
              {m.content}
            </p>

            <div className="flex flex-wrap gap-3 text-sm">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditing(m.id);
                  setContent(m.content);
                  setSubject(m.subject ?? '');
                  setCategory(m.category);
                }}
              >
                Editar
              </button>

              <button
                type="button"
                disabled={busy || !m.confirmed}
                onClick={() => void run(() =>
                  toggleLexMemory(userId, m.id, !m.active)
                )}
              >
                {m.active ? 'Desativar' : 'Ativar'}
              </button>

              <button
                type="button"
                disabled={busy}
                className="text-rose-300"
                onClick={async () => {
                  if (await uiConfirm('Excluir esta memória?')) {
                    void run(async () => {
                      await deleteLexMemory(userId, m.id);
                      if (editing === m.id) reset();
                    });
                  }
                }}
              >
                Excluir
              </button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
