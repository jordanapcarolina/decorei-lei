import { SectionBox as DS9SectionBox } from "../../components/ui/designSystem";
import { Button as DSButton, Select as DSSelect } from "../../components/ui/designSystem";
import { SectionTitle } from '../../components/ui/designSystem';
import { useEffect, useMemo, useState } from 'react';
import type { LawArticleItem } from '../../types';
import {
  getAvailableLawPreferences,
  loadLawPreferences,
  saveLawPreferences,
  removeLawPreference,
  type LawPreference,
} from '../../services/lawPreferencesService';

interface Props {
  userId: string;
  laws: LawArticleItem[];
  preferences: LawPreference[];
  onSaved: (preferences: LawPreference[]) => void;
}

export function LawPreferencesPanel({
  userId,
  laws,
  preferences,
  onSaved,
}: Props) {

  const groups = useMemo(
    () => getAvailableLawPreferences(laws),
    [laws]
  );

  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    setDraft(Object.fromEntries(
      preferences.map(item => [
        item.law_identifier,
        item.law_version,
      ])
    ));
  }, [preferences]);

  async function handleSave() {
    setSaving(true);
    setFeedback('');

    try {
      const selected = groups.flatMap(group => {
        const version = draft[group.identifier];

        return version
          ? [{
              law_identifier: group.identifier,
              law_version: version,
            }]
          : [];
      });

      await saveLawPreferences(userId, selected, laws);

      for (const group of groups) {
        if (
          !draft[group.identifier] &&
          preferences.some(
            item => item.law_identifier === group.identifier
          )
        ) {
          await removeLawPreference(userId, group.identifier);
        }
      }

      const updated = await loadLawPreferences(userId);

      onSaved(updated);
      setFeedback('Configurações salvas com sucesso.');

    } catch (error) {
      setFeedback(
        error instanceof Error
          ? error.message
          : 'Não foi possível salvar as configurações.'
      );

      try {
        onSaved(await loadLawPreferences(userId));
      } catch {
        setFeedback(
          'Falha ao salvar ou recarregar. Confira a conexão.'
        );
      }

    } finally {
      setSaving(false);
    }
  }

  return (
    <DS9SectionBox className="ds-page ds-panel space-y-5 text-slate-100">
      <header className="space-y-2">
        <SectionTitle className="font-bold text-sky-300">
          Legislações de estudo
        </SectionTitle>
        <p className="text-sm text-slate-300">
          Configure as versões exigidas pelo edital.
          A escolha será utilizada nos próximos cadastros.
        </p>
      </header>

      {groups.length === 0 && (
        <div className="rounded-2xl border border-sky-400/20 bg-[#131c31] p-5 text-slate-300">
          Nenhuma legislação conferida disponível.
          Cadastre e confira os artigos para configurar
          suas versões de estudo.
        </div>
      )}

      {groups.map(group => {
        const selected = group.versions.find(
          item => item.version === draft[group.identifier]
        );

        const unavailable =
          Boolean(draft[group.identifier]) && !selected;

        return (
          <div
            key={group.identifier}
            className="rounded-2xl border border-sky-400/20 bg-[#131c31] p-5 space-y-4"
          >
            <p className="text-sm text-slate-400">
              {group.subject}
            </p>

            <h3 className="font-semibold text-sky-100">
              {group.title}
            </h3>

            <label className="block space-y-2">
              <span className="text-slate-200">
                Versão utilizada nos estudos
              </span>

              <DSSelect
                value={draft[group.identifier] ?? ''}
                disabled={saving}
                onChange={event => setDraft(previous => ({
                  ...previous,
                  [group.identifier]: event.target.value,
                }))}
                className="w-full rounded-xl border border-sky-400/30 bg-[#071329] p-3 text-white"
              >
                <option value="">
                  Não configurar
                </option>

                {unavailable && (
                  <option value={draft[group.identifier]}>
                    Versão anterior indisponível
                  </option>
                )}

                {group.versions.map(version => (
                  <option
                    key={version.version}
                    value={version.version}
                  >
                    {version.version} — {version.articleCount} artigos
                  </option>
                ))}
              </DSSelect>
            </label>

            {selected && (
              <p className="text-sm text-sky-300">
                {selected.articleCount} artigos conferidos
              </p>
            )}

            {unavailable && (
              <p className="text-sm text-amber-300">
                Selecione uma versão disponível.
              </p>
            )}
          </div>
        );
      })}

      {groups.length > 0 && (
        <DSButton
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="ds-primary w-full disabled:opacity-50"
        >
          {saving
            ? 'Salvando configurações...'
            : 'Salvar configurações'}
        </DSButton>
      )}

      {feedback && (
        <p role="status" className="text-sm text-sky-100">
          {feedback}
        </p>
      )}
    </DS9SectionBox>
  );
}