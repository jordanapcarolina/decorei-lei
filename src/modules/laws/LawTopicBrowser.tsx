import { Button as DSButton, Input as DSInput, Select as DSSelect } from "../../components/ui/designSystem";
import { LawReadingButton } from './LawReadingButton';
import { compareLawArticleNumbers } from '../../services/lawOrderingService';

// LAW_TOPIC_ORDER_UI_V1

import { classifyLawDevices } from '../../services/lawDeviceAiService';
// LAW_TOPIC_BROWSER_V1

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../services/supabaseClient';
import type { LawArticleItem } from '../../types';

type Mode = 'theme' | 'subtheme';

interface Device {
  id: string;
  law_article_id: string;
  reference: string;
  content: string;
  device_type: string;
  position: number;
  is_revoked: boolean;
  classification_status: string;
}

interface Topic {
  device_id: string;
  theme: string;
  subtheme: string;
  confidence: string;
  needs_review: boolean;
}

interface Props {
  articles: LawArticleItem[];
  mode: Mode;
}

const normalize = (value: string) =>
  value.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export function LawTopicBrowser({ articles, mode }: Props) {

  const [devices, setDevices] = useState<Device[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  // LAW_RETRY_CLASSIFICATION_V1

  const [isAdmin, setIsAdmin] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryFeedback, setRetryFeedback] = useState('');

  useEffect(() => {

    let active = true;

    async function checkPermission() {

      try {

        const { data: authData } =
          await supabase.auth.getUser();

        if (!authData.user) return;

        const { data, error } = await supabase
          .from('profiles')
          .select('is_admin')
          .eq('id', authData.user.id)
          .maybeSingle();

        if (active && !error) {
          setIsAdmin(data?.is_admin === true);
        }

      } catch {
        if (active) setIsAdmin(false);
      }
    }

    void checkPermission();

    return () => {
      active = false;
    };

  }, []);

  const [subject, setSubject] = useState('');
  const [legislation, setLegislation] = useState('');
  const [search, setSearch] = useState('');
  const [selectedGroup, setSelectedGroup] = useState('');

  const articleMap = useMemo(
    () => new Map(
      articles.map(article => [String(article.id), article])
    ),
    [articles]
  );

  const articleIds = useMemo(
    () => [...new Set(
      articles.map(article => String(article.id || ''))
        .filter(Boolean)
    )].sort().join(','),
    [articles]
  );

  useEffect(() => {

    let active = true;

    async function load() {

      setLoading(true);
      setError('');
      setDevices([]);
      setTopics([]);

      try {

        const ids = articleIds.split(',').filter(Boolean);
        const loadedDevices: Device[] = [];
        const loadedTopics: Topic[] = [];

        for (let i = 0; i < ids.length; i += 50) {

          const batch = ids.slice(i, i + 50);

          for (let offset = 0; ; offset += 500) {

            if (!active) return;

            const { data, error } = await supabase
              .from('law_devices')
              .select(
                'id,law_article_id,reference,content,device_type,position,is_revoked,classification_status'
              )
              .in('law_article_id', batch)
              .order('id')
              .range(offset, offset + 499);

            if (error) throw error;

            const rows = (data || []) as Device[];

            loadedDevices.push(...rows);

            if (rows.length < 500) break;
          }
        }

        const deviceIds = loadedDevices
          .filter(device => !device.is_revoked)
          .map(device => device.id);

        for (let i = 0; i < deviceIds.length; i += 50) {

          const batch = deviceIds.slice(i, i + 50);

          for (let offset = 0; ; offset += 500) {

            if (!active) return;

            const { data, error } = await supabase
              .from('law_device_topics')
              .select(
                'device_id,theme,subtheme,confidence,needs_review'
              )
              .in('device_id', batch)
              .order('id')
              .range(offset, offset + 499);

            if (error) throw error;

            const rows = (data || []) as Topic[];

            loadedTopics.push(...rows);

            if (rows.length < 500) break;
          }
        }

        if (active) {
          setDevices(loadedDevices);
          setTopics(loadedTopics);
        }

      } catch (err) {

        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Não foi possível carregar a classificação.'
          );
        }

      } finally {

        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
    };

  }, [articleIds, reload]);

  useEffect(() => {
    setSelectedGroup('');
  }, [mode, subject, legislation, search]);

  const subjects = useMemo(
    () => [...new Set(
      articles.map(article => article.materia)
        .filter(Boolean)
    )].sort((a,b) => a.localeCompare(b,'pt-BR')),
    [articles]
  );

  const legislations = useMemo(
    () => [...new Set(
      articles
        .filter(article =>
          !subject || article.materia === subject
        )
        .map(article => article.titulo_lei)
        .filter(Boolean)
    )].sort((a,b) => a.localeCompare(b,'pt-BR')),
    [articles, subject]
  );

  const filteredDevices = useMemo(
    () => devices.filter(device => {

      const article = articleMap.get(device.law_article_id);

      if (!article || device.is_revoked) return false;

      if (subject && article.materia !== subject) {
        return false;
      }

      if (
        legislation &&
        article.titulo_lei !== legislation
      ) {
        return false;
      }

      return true;
    }),
    [devices, articleMap, subject, legislation]
  );

  const deviceMap = useMemo(
    () => new Map(
      filteredDevices.map(device => [device.id, device])
    ),
    [filteredDevices]
  );

  const groups = useMemo(() => {

    const result = new Map<
      string,
      {
        label: string;
        devices: Map<string, Device>;
        needsReview: boolean;
      }
    >();

    const query = normalize(search);

    for (const topic of topics) {

      const device = deviceMap.get(topic.device_id);

      if (!device) continue;

      const article = articleMap.get(device.law_article_id);

      const label = mode === 'theme'
        ? topic.theme
        : `${topic.theme} — ${topic.subtheme}`;

      const haystack = normalize([
        topic.theme,
        topic.subtheme,
        device.reference,
        device.content,
        article?.titulo_lei || ''
      ].join(' '));

      if (query && !haystack.includes(query)) continue;

      const key = normalize(label);

      const group = result.get(key) || {
        label,
        devices: new Map<string, Device>(),
        needsReview: false
      };

      group.devices.set(device.id, device);

      group.needsReview =
        group.needsReview ||
        topic.needs_review ||
        topic.confidence !== 'alta';

      result.set(key, group);
    }

    return [...result.entries()].sort(
      (a,b) => a[1].label.localeCompare(b[1].label,'pt-BR')
    );

  }, [topics, deviceMap, articleMap, mode, search]);

  const selected = groups.find(
    ([key]) => key === selectedGroup
  )?.[1];

  const pendingCount = filteredDevices.filter(
    device => device.classification_status !== 'classified'
  ).length;

  // LAW_RETRY_CLASSIFICATION_V2

  const retryCandidates = filteredDevices.filter(
    device =>
      (
        device.classification_status === 'pending' ||
        device.classification_status === 'review_required'
      ) &&
      !device.is_revoked &&
      device.content.trim().length > 0 &&
      device.content.length <= 16000
  );

  const handleRetryClassification = async () => {

    if (
      !isAdmin ||
      retrying ||
      loading ||
      retryCandidates.length === 0
    ) {
      return;
    }

    setRetrying(true);
    setRetryFeedback('');

    try {

      const batch = retryCandidates.slice(0, 40);

      const preparedArticles = articles.map(article => ({
        id: String(article.id),
        titulo_lei: article.titulo_lei,
        materia: article.materia,
        numero_artigo: article.numero_artigo,
        texto_artigo: article.texto_artigo
      }));

      const classifications = await classifyLawDevices(
        batch,
        preparedArticles
      );

      if (classifications.length === 0) {

        setRetryFeedback(
          'Nenhuma classificação recuperada. Verifique as APIs ou tente novamente mais tarde.'
        );

        return;
      }

      const { data, error } = await supabase.rpc(
        'retry_law_device_topics_v1',
        {
          p_topics: classifications
        }
      );

      if (error) {
        throw new Error(error.message);
      }

      setRetryFeedback(
        `${Number(data || 0)} dispositivos atualizados. ` +
        'As classificações inconclusivas continuam pendentes.'
      );

      setReload(value => value + 1);

    } catch (err) {

      setRetryFeedback(
        err instanceof Error
          ? err.message
          : 'Não foi possível recuperar as classificações.'
      );

    } finally {

      setRetrying(false);
    }
  };

  const structuredArticleIds = new Set(
    devices.map(device => device.law_article_id)
  );

  const unstructuredCount = articles.filter(
    article =>
      (!subject || article.materia === subject) &&
      (!legislation || article.titulo_lei === legislation) &&
      !structuredArticleIds.has(String(article.id))
  ).length;

  return (
    <section className="space-y-5">

      <div className="rounded-xl border border-sky-400/20 bg-[#0f1626] p-4 space-y-4">

        <h2 className="text-base font-semibold text-sky-200">
          {mode === 'theme'
            ? 'Consultar por tema'
            : 'Consultar por subtema'}
        </h2>

        <div className="grid gap-3 md:grid-cols-2">

          <DSSelect
            value={subject}
            onChange={event => {
              setSubject(event.target.value);
              setLegislation('');
            }}
            className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-white"
          >
            <option value="">Todas as matérias</option>

            {subjects.map(item => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </DSSelect>

          <DSSelect
            value={legislation}
            onChange={event =>
              setLegislation(event.target.value)
            }
            className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-white"
          >
            <option value="">Todas as legislações</option>

            {legislations.map(item => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </DSSelect>

        </div>

        <DSInput
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="Pesquisar assunto, dispositivo ou texto legal..."
          className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3 text-white"
        />

        <DSButton
          type="button"
          onClick={() => setReload(value => value + 1)}
          disabled={loading}
          className="rounded-lg border border-sky-400/30 px-4 py-2 text-sky-200 disabled:opacity-50"
        >
          Atualizar dados
        </DSButton>

      </div>

      {isAdmin && !loading && !error && (

        <section className="rounded-xl border border-sky-400/20 bg-[#0f1626] p-4 space-y-3">

          <h3 className="font-semibold text-sky-200">
            Recuperação de classificações
          </h3>

          <p className="text-sm text-slate-400">
            {retryCandidates.length} dispositivos disponíveis
            para classificação nos filtros selecionados.
          </p>

          <DSButton
            type="button"
            disabled={
              retrying ||
              loading ||
              retryCandidates.length === 0
            }
            onClick={() => void handleRetryClassification()}
            className="ds-control-action bg-sky-500/20 text-sky-200 disabled:opacity-50"
          >

            {retrying
              ? 'Classificando dispositivos...'
              : 'Recuperar classificações pendentes'}

          </DSButton>

          <p className="text-xs text-slate-400">
            Até 40 dispositivos por execução.
            Classificações existentes serão preservadas.
          </p>

        </section>

      )}

      {retryFeedback && (
        <p
          role="status"
          className="rounded-lg border border-slate-700 p-3 text-sm text-slate-200"
        >
          {retryFeedback}
        </p>
      )}

      {loading ? (

        <p className="text-slate-400">
          Carregando estrutura legislativa...
        </p>

      ) : error ? (

        <p className="text-red-300">{error}</p>

      ) : (

        <>

          {(pendingCount > 0 || unstructuredCount > 0) && (
            <div className="rounded-lg border border-amber-400/20 p-3 text-sm text-amber-200">

              {pendingCount > 0 && (
                <p>
                  {pendingCount} dispositivos pendentes
                  ou com classificação a revisar.
                </p>
              )}

              {unstructuredCount > 0 && (
                <p>
                  {unstructuredCount} artigos ainda sem
                  estrutura temática cadastrada.
                </p>
              )}

              <p className="mt-2 text-slate-400">
                Consulte a aba Artigo para acessar
                o texto integral disponível.
              </p>

            </div>
          )}

          <div className="grid gap-3 lg:grid-cols-[minmax(180px,1fr)_2fr]">

            <div className="space-y-2">

              {groups.length === 0 && (
                <p className="text-slate-400">
                  Nenhuma classificação encontrada.
                </p>
              )}

              {groups.map(([key,group]) => (

                <DSButton
                  type="button"
                  key={key}
                  onClick={() => setSelectedGroup(key)}
                  className={`w-full rounded-md border px-3 py-2 text-left text-sm ${
                    selectedGroup === key
                      ? 'border-sky-400 bg-sky-400/10'
                      : 'border-slate-700 bg-[#0f1626]'
                  }`}
                >

                  <div className="font-semibold text-white">
                    {group.label}
                  </div>

                  <div className="mt-1 text-xs text-slate-400">
                    {group.devices.size} dispositivos
                    {group.needsReview
                      ? ' · Classificação a revisar'
                      : ''}
                  </div>

                </DSButton>

              ))}

            </div>

            <div className="space-y-4">

              {!selected && groups.length > 0 && (
                <p className="text-slate-400">
                  Selecione um assunto para consultar
                  os dispositivos correspondentes.
                </p>
              )}

              {selected && (

                <>

                  <h3 className="text-lg font-bold text-sky-200">
                    {selected.label}
                  </h3>

                  {[...selected.devices.values()]
                    .sort((a,b) => {

                      const first = articleMap.get(
                        a.law_article_id
                      );

                      const second = articleMap.get(
                        b.law_article_id
                      );

                      return (
                        (first?.titulo_lei || '').localeCompare(
                          second?.titulo_lei || '',
                          'pt-BR'
                        ) ||
                        (first?.law_identifier || '').localeCompare(
                          second?.law_identifier || '',
                          'pt-BR'
                        ) ||
                        (first?.law_version || '').localeCompare(
                          second?.law_version || '',
                          'pt-BR'
                        ) ||
                        compareLawArticleNumbers(
                          first?.numero_artigo || '',
                          second?.numero_artigo || ''
                        ) ||
                        a.position - b.position
                      );
                    })
                    .map(device => {

                      const article = articleMap.get(
                        device.law_article_id
                      );

                      return (

                        <article
                          key={device.id}
                          className="rounded-lg border border-slate-700/60 bg-[#0f1626] p-3 space-y-2"
                        >

                          <p className="text-xs text-slate-400">
                            {article?.materia}
                            {' · '}
                            {article?.titulo_lei}
                          </p>

                          <h4 className="font-bold text-sky-200">
                            {device.reference}
                          </h4>

                          <p className="whitespace-pre-wrap text-sm leading-7 text-slate-100">
                            {device.content}
                          </p>

                          <div className="flex flex-wrap gap-2">

                            {topics
                              .filter(topic =>
                                topic.device_id === device.id
                              )
                              .map((topic,index) => (

                                <span
                                  key={index}
                                  className="rounded-md bg-slate-800 px-2 py-1 text-xs text-slate-300"
                                >
                                  {topic.subtheme}
                                </span>

                              ))}

                          </div>

                          <details className="border-t border-slate-700 pt-3">

                            <summary className="cursor-pointer text-sm font-semibold text-sky-300">
                              Consultar artigo integral
                            </summary>

                            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                              {article?.texto_artigo}
                            </p>

                            {article?.texto_artigo?.trim() && (
                              <LawReadingButton
                                articleId={String(article.id || '')}
                                revoked={article.is_revoked}
                              />
                            )}

                          </details>

                          <p className="text-xs text-slate-400">
                            {article?.is_verified
                              ? 'Fonte cadastrada como verificada.'
                              : 'Fonte ainda não verificada.'}
                          </p>

                        </article>

                      );
                    })}

                </>

              )}

            </div>

          </div>

        </>

      )}

    </section>
  );
}