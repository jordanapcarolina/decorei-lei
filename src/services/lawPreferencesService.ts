import { supabase } from './supabaseClient';
import type { LawArticleItem, QuestionPayload } from '../types';

export interface LawPreference {
  law_identifier: string;
  law_version: string;
}

export interface AvailableLawVersion {
  version: string;
  articleCount: number;
}

export interface AvailableLawPreference {
  identifier: string;
  title: string;
  subject: string;
  versions: AvailableLawVersion[];
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// LAW_PREFERENCES_V1
export function getAvailableLawPreferences(
  laws: LawArticleItem[]
): AvailableLawPreference[] {

  const groups = new Map<string, AvailableLawPreference>();

  for (const law of laws) {

    const identifier = law.law_identifier?.trim();
    const version = law.law_version?.trim();

    if (
      !identifier ||
      !version ||
      law.is_verified !== true ||
      !law.verified_at ||
      !law.official_source?.trim() ||
      !law.texto_artigo?.trim()
    ) {
      continue;
    }

    let group = groups.get(identifier);

    if (!group) {
      group = {
        identifier,
        title: law.titulo_lei,
        subject: law.materia,
        versions: [],
      };

      groups.set(identifier, group);
    }

    const existing = group.versions.find(
      item => item.version === version
    );

    if (existing) {
      existing.articleCount += 1;
    } else {
      group.versions.push({
        version,
        articleCount: 1,
      });
    }
  }

  return Array.from(groups.values()).sort(
    (a, b) =>
      a.subject.localeCompare(b.subject, 'pt-BR') ||
      a.title.localeCompare(b.title, 'pt-BR')
  );
}

export async function loadLawPreferences(
  userId: string
): Promise<LawPreference[]> {

  if (!userId) {
    throw new Error('Usuário não identificado.');
  }

  const preferences: LawPreference[] = [];
  const pageSize = 500;
  let offset = 0;

  while (true) {

    const { data, error } = await supabase
      .from('user_law_preferences')
      .select('law_identifier, law_version')
      .eq('user_id', userId)
      .order('law_identifier')
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(error.message);
    }

    const page = (data ?? []) as LawPreference[];

    preferences.push(...page);

    if (page.length < pageSize) break;

    offset += page.length;
  }

  return preferences;
}

export async function saveLawPreferences(
  userId: string,
  preferences: LawPreference[],
  laws: LawArticleItem[]
): Promise<void> {

  if (!userId) {
    throw new Error('Usuário não identificado.');
  }

  const available = getAvailableLawPreferences(laws);

  const identifiers = new Set<string>();

  for (const preference of preferences) {

    if (identifiers.has(preference.law_identifier)) {
      throw new Error('Preferência legislativa duplicada.');
    }

    identifiers.add(preference.law_identifier);

    const group = available.find(
      item => item.identifier === preference.law_identifier
    );

    if (!group?.versions.some(
      item => item.version === preference.law_version
    )) {
      throw new Error(
        'A versão selecionada não está disponível ou conferida.'
      );
    }
  }

  if (preferences.length === 0) return;

  const rows = preferences.map(preference => ({
    user_id: userId,
    law_identifier: preference.law_identifier,
    law_version: preference.law_version,
    updated_at: new Date().toISOString(),
  }));

  const { error } = await supabase
    .from('user_law_preferences')
    .upsert(rows, {
      onConflict: 'user_id,law_identifier',
    });

  if (error) {
    throw new Error(error.message);
  }
}

export async function removeLawPreference(
  userId: string,
  identifier: string
): Promise<void> {

  if (!userId || !identifier.trim()) {
    throw new Error('Preferência inválida.');
  }

  const { error } = await supabase
    .from('user_law_preferences')
    .delete()
    .eq('user_id', userId)
    .eq('law_identifier', identifier);

  if (error) {
    throw new Error(error.message);
  }
}

// LAW_PREFERENCES_STRICT_V2
export function applyLawPreferences(
  payload: QuestionPayload,
  preferences: LawPreference[],
  laws: LawArticleItem[]
): QuestionPayload {

  const classification = payload.legalClassification;

  if (!classification) return payload;

  const devices = classification.devices.map(device => {

    // Preservar vinculacoes existentes somente quando
    // o artigo correspondente permanece disponivel.

    if (device.verified && device.lawArticleId) {

      const existing = laws.find(law =>
        law.is_revoked !== true &&
        String(law.id) === String(device.lawArticleId) &&
        law.law_version === device.lawVersion &&
        law.is_verified === true &&
        Boolean(law.verified_at) &&
        Boolean(law.official_source?.trim()) &&
        Boolean(law.texto_artigo?.trim())
      );

      if (existing) {
        return device;
      }
    }

    // Remover referencias nao confirmadas.

    const cleanDevice = {
      ...device,
      lawVersion: undefined,
      lawArticleId: undefined,
      source: undefined,
      verified: false,
    };

    const name = normalize(device.legislation);

    if (!name) return cleanDevice;

    const identifiers = Array.from(new Set(
      laws
        .filter(law =>
          law.law_identifier &&
          (
            normalize(law.titulo_lei) === name ||
            normalize(law.law_identifier) === name
          )
        )
        .map(law => law.law_identifier!)
    ));

    // Legislacao ambigua ou inexistente.

    if (identifiers.length !== 1) {
      return cleanDevice;
    }

    const selected = preferences.filter(
      item => item.law_identifier === identifiers[0]
    );

    // Exigir exatamente uma preferencia explicita.

    if (selected.length !== 1) {
      return cleanDevice;
    }

    const preference = selected[0];

    const validVersion = laws.some(law =>
      law.law_identifier === preference.law_identifier &&
      law.law_version === preference.law_version &&
      law.is_verified === true &&
      Boolean(law.verified_at) &&
      Boolean(law.official_source?.trim()) &&
      Boolean(law.texto_artigo?.trim())
    );

    if (!validVersion) return cleanDevice;

    return {
      ...cleanDevice,
      legislation: preference.law_identifier,
      lawVersion: preference.law_version,
    };
  });

  return {
    ...payload,
    legalClassification: {
      ...classification,
      status:
        classification.status === 'verified' &&
        devices.some(device => !device.verified)
          ? 'identified'
          : classification.status,
      devices,
    },
  };
}
