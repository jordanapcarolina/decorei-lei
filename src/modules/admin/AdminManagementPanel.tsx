import { SectionBox as DS9SectionBox } from "../../components/ui/designSystem";
import { Button as DSButton, Input as DSInput, Select as DSSelect, Textarea as DSTextarea } from "../../components/ui/designSystem";
import { uiConfirm } from '../../components/ui/dialogs';
import { QuestionComplexityPanel } from './QuestionComplexityPanel';
import {
  archiveSelectedRemoteDraft,
  listRemoteImportDrafts,
  listDeletedQuestions,
  restoreDeletedQuestion,
  checkAdm12Health
} from '../../services/adminDraftRemoteService';

import {
  recoverSelectedRemoteDraft
} from '../../services/batchDraftService';
import {
  loadAdminRemoteState,
  saveAdminRemoteState,
  adminBulkClassify,
  loadAdminQuestionVersions,
  restoreAdminQuestionVersion,
  checkAdminHealth,
  findSimilarQuestions,
  type AdminQuestionVersion
} from '../../services/adminRemoteService';
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../services/supabaseClient';
import { analyzeQuestionWithLex } from '../../services/lexStudiumService';
import type { Question, SubjectItem, LawArticleItem } from '../../types';

type Props = {
  questions: Question[];
  subjects: SubjectItem[];
  laws: LawArticleItem[];
  onUpdated?: (question: Question) => void;
};

type Snapshot = {
  id: string;
  date: string;
  question: Question;
};

type Draft = {
  id: string;
  title: string;
  text: string;
  date: string;
};

type Topic = {
  id: string;
  title: string;
  subject_name: string;
  edict_id: string;
};

type Store = {
  drafts: Draft[];
  history: Snapshot[];
  references: Record<string, string[]>;
  audits: Record<string, string>;
};

const emptyStore: Store = {
  drafts: [],
  history: [],
  references: {},
  audits: {}
};

const normalize = (value: unknown) =>
  String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const fingerprint = (q: Question) =>
  JSON.stringify([
    normalize(q.prompt || q.full_text),
    (q.payload?.options || []).map(normalize).sort()
  ]);

const field =
  'w-full rounded-lg border border-sky-400/20 bg-slate-950/70 p-2 text-sm text-slate-100';

const action = 'ds-control-action';

export function AdminManagementPanel({
  questions,
  subjects,
  laws,
  onUpdated
}: Props) {
  const [userId, setUserId] = useState('');
  const [store, setStore] = useState<Store>(emptyStore);
  const [ready, setReady] = useState(false);

  // ADM11_REMOTE_INTEGRATION
  const [remoteRevision, setRemoteRevision] = useState(0);

  // ADM12_REMOTE_CONTROLS
  const [autoSync,setAutoSync] = useState(true);
  const [draftStatus,setDraftStatus] = useState('');
  const [remoteDrafts,setRemoteDrafts] = useState<
    Awaited<ReturnType<typeof listRemoteImportDrafts>>
  >([]);
  const [deletedQuestions,setDeletedQuestions] = useState<
    Awaited<ReturnType<typeof listDeletedQuestions>>
  >([]);
  const [adm12Health,setAdm12Health] = useState('');
  const [remoteReady, setRemoteReady] = useState(false);
  const [remoteBase, setRemoteBase] = useState('');
  const [remoteMessage, setRemoteMessage] = useState('');
  const [versions, setVersions] = useState<AdminQuestionVersion[]>([]);
  const [similarQuestions, setSimilarQuestions] =
    useState<ReturnType<typeof findSimilarQuestions>>([]);
  const [healthReport, setHealthReport] = useState('');
  const [open, setOpen] = useState(true);
  const [section, setSection] = useState('bank');

  const [inactiveQuestions,setInactiveQuestions] =
    useState<Question[]>([]);

  async function loadInactiveQuestions() {
    const {data,error} = await supabase
      .from('questions')
      .select('*')
      .eq('active',false)
      .order('id')
      .limit(500);

    if (error) throw new Error(error.message);

    setInactiveQuestions((data ?? []) as Question[]);
  }

  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);

  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [currentId, setCurrentId] = useState('');
  const [localQuestions, setLocalQuestions] = useState<Question[]>([]);
  const [newSubject, setNewSubject] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [newSubtopic, setNewSubtopic] = useState('');
  const [referenceId, setReferenceId] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftText, setDraftText] = useState('');
  const [draftId, setDraftId] = useState('');
  const [aiResult, setAiResult] = useState('');
  const [topics, setTopics] = useState<Topic[]>([]);
  const [topicId, setTopicId] = useState('');

  useEffect(() => {
    let alive = true;

    void supabase.auth.getUser().then(({ data, error }) => {
      if (!alive) return;

      if (error || !data.user) {
        setFeedback('Conta nao identificada.');
        return;
      }

      const id = data.user.id;
      setUserId(id);

      try {
        const raw = localStorage.getItem('decorei:adm:v1:' + id);

        if (raw) {
          const parsed = JSON.parse(raw);

          setStore({
            drafts: Array.isArray(parsed.drafts) ? parsed.drafts : [],
            history: Array.isArray(parsed.history) ? parsed.history : [],
            references: parsed.references || {},
            audits: parsed.audits || {}
          });
        }

        setReady(true);
      } catch {
        setFeedback('Falha ao recuperar dados administrativos locais.');
      }
    });

    return () => { alive = false; };
  }, []);

  function persist(next: Store) {
    if (!ready || !userId) {
      throw new Error('Armazenamento administrativo indisponivel.');
    }

    localStorage.setItem(
      'decorei:adm:v1:' + userId,
      JSON.stringify(next)
    );

    setStore(next);
  }

  useEffect(() => {
    const handler = (event: Event) => {
      setDraftStatus(
        String((event as CustomEvent).detail || '')
      );
    };

    window.addEventListener('decorei:adm12-status',handler);

    return () => {
      window.removeEventListener('decorei:adm12-status',handler);
    };
  },[]);

  useEffect(() => {
    if (!autoSync || !remoteReady || !ready || busy || !userId) {
      return;
    }

    let running = false;

    const synchronize = async () => {
      if (running || !navigator.onLine) return;

      running = true;

      try {
        await synchronizeRemote();
      } finally {
        running = false;
      }
    };

    const timer = window.setInterval(
      () => void synchronize(),
      15000
    );

    const onFocus = () => void synchronize();

    window.addEventListener('focus',onFocus);
    window.addEventListener('online',onFocus);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus',onFocus);
      window.removeEventListener('online',onFocus);
    };
  },[
    autoSync,
    remoteReady,
    ready,
    busy,
    userId,
    store,
    remoteRevision,
    remoteBase
  ]);

  useEffect(() => {
    if (!ready || !userId || section !== 'drafts') return;

    let cancelled = false;

    listRemoteImportDrafts(userId)
      .then(items => {
        if (!cancelled) setRemoteDrafts(items);
      })
      .catch(error => {
        if (!cancelled) {
          setDraftStatus(
            'Falha ao carregar rascunhos remotos: ' +
            String(error)
          );
        }
      });

    return () => {
      cancelled = true;
    };
  },[ready,userId,section]);

  async function connectRemote() {
    if (!userId || !ready) return;

    try {
      const remote = await loadAdminRemoteState(userId);

      if (remote) {
        const incoming = remote.payload as Store;

        if (
          !incoming ||
          !Array.isArray(incoming.drafts) ||
          !Array.isArray(incoming.history) ||
          !incoming.references ||
          !incoming.audits
        ) {
          throw new Error('Estrutura remota invalida.');
        }

        const localText = JSON.stringify(store);
        const remoteText = JSON.stringify(incoming);

        if (
          localText !== remoteText &&
          localText !== JSON.stringify(emptyStore)
        ) {
          const accept = await uiConfirm(
            'Existe uma versao remota diferente. ' +
            'Carregar a versao remota? ' +
            'A versao local sera preservada em backup.'
          );

          if (!accept) {
            setRemoteMessage(
              'Conexao cancelada. Dados locais preservados.'
            );
            return;
          }

          localStorage.setItem(
            'decorei:adm:backup:' + userId + ':' + Date.now(),
            localText
          );
        }

        persist(incoming);
        setRemoteRevision(remote.revision);
        setRemoteBase(remoteText);
      } else {
        const revision = await saveAdminRemoteState(
          userId, store, 0
        );

        setRemoteRevision(revision);
        setRemoteBase(JSON.stringify(store));
      }

      setRemoteReady(true);
      setRemoteMessage('Sincronização remota conectada.');

    } catch (error) {
      setRemoteMessage(String(error));
    }
  }

  async function synchronizeRemote() {
    if (!remoteReady) {
      await connectRemote();
      return;
    }

    try {
      const localText = JSON.stringify(store);
      const remote = await loadAdminRemoteState(userId);

      if (!remote) {
        throw new Error('Estado remoto indisponivel.');
      }

      if (remote.revision !== remoteRevision) {
        if (localText !== remoteBase) {
          throw new Error(
            'Conflito entre dispositivos. ' +
            'Dados locais preservados. Use conectar novamente ' +
            'para conferir a versao remota.'
          );
        }

        const incoming = remote.payload as Store;

        if (
          !incoming ||
          !Array.isArray(incoming.drafts) ||
          !Array.isArray(incoming.history) ||
          !incoming.references ||
          !incoming.audits
        ) {
          throw new Error('Estrutura remota invalida.');
        }

        persist(incoming);
        setRemoteRevision(remote.revision);
        setRemoteBase(JSON.stringify(incoming));
        setRemoteMessage('Dados recebidos de outro dispositivo.');
        return;
      }

      if (localText === remoteBase) {
        setRemoteMessage('Dados sincronizados.');
        return;
      }

      const revision = await saveAdminRemoteState(
        userId,
        store,
        remoteRevision
      );

      setRemoteRevision(revision);
      setRemoteBase(localText);
      setRemoteMessage('Dados salvos no Supabase.');

    } catch (error) {
      setRemoteMessage(String(error));
    }
  }

  async function verifyAccount() {
    const { data, error } = await supabase.auth.getUser();

    if (error || data.user?.id !== userId || !ready) {
      throw new Error('Sessao administrativa invalida.');
    }
  }

  const bank = useMemo(() => {
    const map = new Map<string, Question>();

    questions.forEach(q => map.set(q.id, q));
    localQuestions.forEach(q => map.set(q.id, q));

    return [...map.values()];
  }, [questions, localQuestions]);

  const current = bank.find(q => q.id === currentId);

  const filtered = useMemo(() => bank.filter(q => {
    const text = normalize([
      q.prompt, q.full_text, q.subject,
      q.topic, q.subtopic, q.article,
      q.banca, q.exam_board
    ].join(' '));

    return (!search || text.includes(normalize(search))) &&
      (!subject || q.subject === subject) &&
      (!status ||
        (status === 'confirmed' && q.payload?.answerConfirmed === true) ||
        (status === 'pending' && q.payload?.answerConfirmed !== true));
  }), [bank, search, subject, status]);

  const duplicateGroups = useMemo(() => {
    const groups = new Map<string, Question[]>();

    for (const q of bank) {
      if (q.payload?.visualAssets?.length) continue;
      if (!normalize(q.prompt || q.full_text)) continue;

      const key = fingerprint(q);
      groups.set(key, [...(groups.get(key) || []), q]);
    }

    return [...groups.values()].filter(group => group.length > 1);
  }, [bank]);

  const hierarchy = useMemo(() => {
    const map = new Map<string, Map<string, Set<string>>>();

    for (const q of bank) {
      const subjectKey = q.subject || 'Sem materia';
      const topicKey = q.topic || 'Sem tema';
      const subtopicKey = q.subtopic || 'Sem subtopico';

      if (!map.has(subjectKey)) map.set(subjectKey, new Map());

      const themes = map.get(subjectKey)!;

      if (!themes.has(topicKey)) themes.set(topicKey, new Set());

      themes.get(topicKey)!.add(subtopicKey);
    }

    return [...map.entries()];
  }, [bank]);

  function chooseQuestion(q: Question) {
    setCurrentId(q.id);
    setNewSubject(q.subject || '');
    setNewTopic(q.topic || '');
    setNewSubtopic(q.subtopic || '');
    setAiResult('');
  }

  async function run(operation: () => Promise<void>) {
    if (busy) return;

    setBusy(true);
    setFeedback('');

    try {
      await verifyAccount();
      await operation();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function updateClassification(
    ids: string[],
    values: { subject: string; topic: string; subtopic: string }
  ) {
    if (!ids.length) throw new Error('Selecione questoes.');

    if (!subjects.some(s => s.name === values.subject)) {
      throw new Error('Selecione uma materia cadastrada.');
    }

    if (ids.length > 500) {
      throw new Error('Limite de 500 questoes por transacao.');
    }

    const updated = await adminBulkClassify(
      userId, ids, values
    );

    const updatedIds = new Set(updated.map(q => q.id));

    setLocalQuestions(previous => [
      ...updated,
      ...previous.filter(q => !updatedIds.has(q.id))
    ]);

    updated.forEach(q => onUpdated?.(q));

    setFeedback(
      updated.length +
      ' questoes atualizadas em transacao unica.'
    );
  }
  function saveDraft() {
    if (!draftTitle.trim() || !draftText.trim()) {
      setFeedback('Informe titulo e conteudo.');
      return;
    }

    try {
      const draft: Draft = {
        id: draftId || crypto.randomUUID(),
        title: draftTitle.trim(),
        text: draftText,
        date: new Date().toISOString()
      };

      persist({
        ...store,
        drafts: [
          draft,
          ...store.drafts.filter(item => item.id !== draft.id)
        ]
      });

      setDraftId('');
      setDraftTitle('');
      setDraftText('');
      setFeedback('Rascunho salvo neste dispositivo.');
    } catch (error) {
      setFeedback(String(error));
    }
  }

  async function analyzeCurrent() {
    if (!current) throw new Error('Selecione uma questao.');

    if (current.payload?.visualAssets?.length) {
      throw new Error('Use a conferencia visual original para esta questao.');
    }

    if (current.payload?.supportTextId && !current.payload?.supportText) {
      throw new Error('Texto de apoio indisponivel.');
    }

    const result = await analyzeQuestionWithLex({
      statement: [
        current.payload?.supportText,
        current.prompt || current.full_text
      ].filter(Boolean).join('\n\n'),
      options: current.payload?.options || [],
      subject: current.subject,
      banca: current.exam_board || current.banca || undefined
    });

    const output = JSON.stringify(result, null, 2);

    setAiResult(output);

    persist({
      ...store,
      audits: {
        ...store.audits,
        [current.id]: output
      }
    });

    setFeedback('Analise registrada. Gabarito original preservado.');
  }

  async function loadEdictTopics() {
    const result: Topic[] = [];

    for (let offset = 0; offset < 10000; offset += 500) {
      const { data, error } = await supabase
        .from('study_edict_topics')
        .select('id,title,subject_name,edict_id')
        .eq('user_id', userId)
        .order('id')
        .range(offset, offset + 499);

      if (error) throw new Error(error.message);

      result.push(...((data || []) as Topic[]));

      if ((data || []).length < 500) break;
    }

    setTopics(result);
    setFeedback(result.length + ' topicos carregados.');
  }

  async function linkEdict() {
    if (!current || !topicId) {
      throw new Error('Selecione questao e topico.');
    }

    if (current.payload?.answerConfirmed !== true) {
      throw new Error('Confirme o gabarito antes de vincular.');
    }

    const topic = topics.find(item => item.id === topicId);

    if (!topic) throw new Error('Topico invalido.');

    if (normalize(topic.subject_name) !== normalize(current.subject)) {
      throw new Error('Materia da questao diferente da materia do topico.');
    }

    const { error } = await supabase
      .from('study_edict_question_links')
      .upsert({
        user_id: userId,
        topic_id: topicId,
        question_id: current.id
      }, {
        onConflict: 'user_id,topic_id,question_id',
        ignoreDuplicates: true
      });

    if (error) throw new Error(error.message);

    setFeedback('Solicitacao de vinculo concluida.');
  }

  function addReference() {
    if (!current || !referenceId) return;

    const law = laws.find(item => item.id === referenceId);

    if (!law || law.is_revoked) {
      setFeedback('Referencia indisponivel ou revogada.');
      return;
    }

    try {
      persist({
        ...store,
        references: {
          ...store.references,
          [current.id]: [...new Set([
            ...(store.references[current.id] || []),
            referenceId
          ])]
        }
      });

      setFeedback('Referencia complementar salva localmente.');
    } catch (error) {
      setFeedback(String(error));
    }
  }

  function exportReport() {
    const data = {
      date: new Date().toISOString(),
      questions: bank.length,
      confirmed: bank.filter(q => q.payload?.answerConfirmed === true).length,
      pending: bank.filter(q => q.payload?.answerConfirmed !== true).length,
      duplicateGroups: duplicateGroups.map(group => group.map(q => q.id)),
      drafts: store.drafts.length,
      history: store.history.length,
      audits: Object.keys(store.audits).length,
      references: store.references,
      invalidConfirmedAnswers: bank.filter(q =>
        q.payload?.answerConfirmed === true &&
        (!Number.isInteger(q.payload.correctIndex) ||
          Number(q.payload.correctIndex) < 0 ||
          Number(q.payload.correctIndex) >= (q.payload.options || []).length)
      ).map(q => q.id)
    };

    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], {
        type: 'text/plain;charset=utf-8'
      })
    );

    const a = document.createElement('a');
    a.href = url;
    a.download = 'LEX_ADM_CONFERENCIA.txt';
    a.click();

    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const sections = [
    ['bank', 'Banco e filtros'],
    ['inactive', 'Questões inativas'],
    ['hierarchy', 'Hierarquia'],
    ['references', 'Referências'],
    ['duplicates', 'Duplicidades'],
    ['drafts', 'Rascunhos'],
    ['history', 'Histórico'],
    ['ai', 'Classificação e auditoria'],
    ['edict', 'Edital'],
    ['validation', 'Integridade']
  ];

  return (
    <DS9SectionBox className="ds-panel space-y-4">
      <DSButton type="button" className={action}
        onClick={() => setOpen(!open)}>
        Gestão avançada {open ? '\u25B4' : '\u25BE'}
      </DSButton>

      {open && <>
        <nav className="flex flex-wrap gap-2">
          {sections.map(([id, label]) => (
            <DSButton key={id} type="button"
              className={action + (section === id ? ' border-sky-400 text-sky-200' : '')}
              onClick={() => {
                // ADM_INACTIVE_AUTOLOAD_V1
                setSection(id);
                if (id === 'inactive') {
                  void run(loadInactiveQuestions);
                }
              }}>
              {label}
            </DSButton>
          ))}
        </nav>

        {feedback && (
          <p role="status" className="text-sm text-sky-200">
            {feedback}
          </p>
        )}

        {!ready && <p className="text-sm">Carregando armazenamento...</p>}

        {section !== 'drafts' && section !== 'hierarchy' &&
          section !== 'duplicates' && section !== 'history' &&
          section !== 'validation' && (
          <DSSelect className={field} value={currentId}
            onChange={e => {
              const q = bank.find(item => item.id === e.target.value);
              if (q) chooseQuestion(q);
              else setCurrentId('');
            }}>
            <option value="">Selecionar questao</option>
            {bank.map(q => (
              <option key={q.id} value={q.id}>
                {q.subject} - {(q.prompt || q.full_text || '').slice(0, 100)}
              </option>
            ))}
          </DSSelect>
        )}

        <div className="rounded-lg border border-sky-400/20 p-3 space-y-2">
          <p className="text-sm font-semibold">
            Sincronização administrativa
          </p>

          <div className="flex flex-wrap gap-2">
            <DSButton type="button" className={action}
              disabled={!ready || busy}
              onClick={() => void run(connectRemote)}>
              Conectar ao Supabase
            </DSButton>

            <DSButton type="button" className={action}
              disabled={!ready || busy}
              onClick={() => void run(synchronizeRemote)}>
              Sincronizar agora
            </DSButton>

            <DSButton type="button" className={action}
              disabled={!ready || busy}
              onClick={() => void run(async () => {
                const result = await checkAdminHealth(userId);
                setHealthReport(JSON.stringify(result,null,2));
              })}>
              Validar permissões
            </DSButton>
          </div>

          <p className="text-xs">
            {remoteReady
              ? 'Revisão remota: ' + remoteRevision
              : 'Persistência local ativa'}
          </p>

          {remoteMessage && (
            <p role="status" className="text-sm">
              {remoteMessage}
            </p>
          )}

          {healthReport && (
            <pre className="overflow-auto text-xs">
              {healthReport}
            </pre>
          )}
        </div>

        {section === 'bank' && current && (
          <QuestionComplexityPanel
            key={current.id}
            question={current}
          />
        )}

        {section === 'bank' && current && (
          <div className="rounded-lg border border-sky-400/20 p-3 space-y-2">
            <p className="font-semibold text-sm">
              Versionamento remoto
            </p>

            <DSButton type="button" className={action}
              disabled={busy}
              onClick={() => void run(async () => {
                setVersions(await loadAdminQuestionVersions(
                  userId,current.id
                ));
              })}>
              Consultar versões
            </DSButton>

            {versions.filter(v =>
              v.question_id === current.id
            ).map(version => (
              <details key={version.id}
                className="border-b border-slate-600 p-2">
                <summary className="cursor-pointer text-sm">
                  {version.operation} -
                  {' '}{new Date(version.changed_at)
                    .toLocaleString('pt-BR')}
                </summary>

                <pre className="max-h-72 overflow-auto whitespace-pre-wrap text-xs">
                  {JSON.stringify(version.previous_data,null,2)}
                </pre>

                {version.previous_data && (
                  <DSButton type="button" className={action}
                    disabled={busy}
                    onClick={async () => {
                      if (!await uiConfirm(
                        'Restaurar os dados da versao anterior?'
                      )) return;

                      void run(async () => {
                        const updated =
                          await restoreAdminQuestionVersion(
                            userId,version.id,current.id
                          );

                        setLocalQuestions(previous => [
                          updated,
                          ...previous.filter(q => q.id !== updated.id)
                        ]);

                        onUpdated?.(updated);

                        setVersions(await loadAdminQuestionVersions(
                          userId,updated.id
                        ));

                        setFeedback('Versao restaurada.');
                      });
                    }}>
                    Restaurar versão
                  </DSButton>
                )}
              </details>
            ))}
          </div>
        )}

        {section === 'bank' && current && (
          <div className="rounded-lg border border-sky-400/20 p-3 space-y-2">
            <DSButton type="button" className={action}
              onClick={() => {
                const matches = findSimilarQuestions(current,bank);
                setSimilarQuestions(matches);
                setFeedback(matches.length + ' questoes semelhantes.');
              }}>
              Buscar questões semelhantes
            </DSButton>

            {similarQuestions
              .filter(item => item.question.id !== current.id)
              .map(item => (
                <div key={item.question.id}
                  className="border-b border-slate-600 p-2 text-sm">
                  <strong>
                    {Math.round(item.similarity * 100)}% de similaridade
                  </strong>
                  <p>
                    {item.question.prompt || item.question.full_text}
                  </p>
                </div>
              ))}
          </div>
        )}

        {/* ADM12_INTERFACE - RASCUNHOS REMOTOS */}
        <div className="rounded-lg border border-sky-400/20 p-3 space-y-3">
          <p className="font-semibold text-sm">
            Sincroniza&ccedil;&atilde;o autom&aacute;tica
          </p>

          <label className="flex items-center gap-2 text-sm">
            <DSInput
              type="checkbox"
              checked={autoSync}
              onChange={event => setAutoSync(event.target.checked)}
            />
            Sincronizar automaticamente a cada 15 segundos
          </label>

          <p className="text-xs">
            Conflitos preservam os dados locais.
          </p>

          <div className="flex flex-wrap gap-2">
            <DSButton
              type="button"
              className={action}
              disabled={busy || !ready}
              onClick={() => void run(async () => {
                setRemoteDrafts(
                  await listRemoteImportDrafts(userId)
                );
              })}
            >
              Rascunhos remotos
            </DSButton>

            <DSButton
              type="button"
              className={action}
              disabled={busy || !ready}
              onClick={() => void run(async () => {
                setDeletedQuestions(
                  await listDeletedQuestions(userId)
                );
              })}
            >
              Quest&otilde;es exclu&iacute;das
            </DSButton>

            <DSButton
              type="button"
              className={action}
              disabled={busy || !ready}
              onClick={() => void run(async () => {
                setAdm12Health(
                  JSON.stringify(
                    await checkAdm12Health(userId),
                    null,
                    2
                  )
                );
              })}
            >
              Diagn&oacute;stico ADM12
            </DSButton>
          </div>

          {draftStatus && (
            <p role="status" className="text-xs">
              {draftStatus}
            </p>
          )}

          {remoteDrafts.map(item => (
            <div key={item.draft_id}
              className="rounded-lg border border-sky-400/20 p-3 space-y-2">

              <p className="font-medium text-sm">
                {item.title}
              </p>

              <p className="text-xs">
                Revis&atilde;o {item.revision}
                {' - '}
                {new Date(item.updated_at)
                  .toLocaleString('pt-BR')}
                {' - '}
                {item.pdf_path ? 'PDF armazenado' : 'Sem PDF'}
              </p>

              <DSButton
                type="button"
                className={action}
                disabled={busy}
                onClick={async () => {
                  if (!await uiConfirm(
                    'Recuperar este rascunho no formulario original?'
                  )) return;

                  void run(async () => {
                    await recoverSelectedRemoteDraft(
                      userId,item.draft_id
                    );

                    setFeedback(
                      'Rascunho recuperado. Atualize a pagina ' +
                      'e abra a importacao original.'
                    );
                  });
                }}
              >
                Recuperar rascunho
              </DSButton>
              <DSButton
                type="button"
                className="ds-control-action ds-control-danger"
                disabled={busy}
                onClick={async () => {
                  if (!await uiConfirm(
                    'Arquivar este rascunho remoto? O histórico será preservado.'
                  )) return;

                  void run(async () => {
                    await archiveSelectedRemoteDraft(
                      userId,item.draft_id,item.revision
                    );

                    setRemoteDrafts(
                      await listRemoteImportDrafts(userId)
                    );

                    setFeedback('Rascunho remoto arquivado.');
                  });
                }}
              >
                Arquivar rascunho remoto
              </DSButton>
            </div>
          ))}

          {deletedQuestions.map(item => (
            <details key={item.id}
              className="rounded-lg border border-sky-400/20 p-3">

              <summary className="cursor-pointer text-sm">
                {String(
                  item.previous_data?.prompt ||
                  item.previous_data?.full_text ||
                  item.question_id
                ).slice(0,180)}
              </summary>

              <p className="text-xs py-2">
                {new Date(item.changed_at)
                  .toLocaleString('pt-BR')}
              </p>

              <pre className="max-h-48 overflow-auto whitespace-pre-wrap text-xs">
                {JSON.stringify(item.previous_data,null,2)}
              </pre>

              <DSButton
                type="button"
                className={action}
                disabled={busy}
                onClick={async () => {
                  if (!await uiConfirm(
                    'Restaurar como questao inativa? ' +
                    'Vinculos e dependencias exigem conferencia.'
                  )) return;

                  void run(async () => {
                    await restoreDeletedQuestion(
                      userId,Number(item.id)
                    );

                    setFeedback(
                      'Questao restaurada como inativa. ' +
                      'Confira as dependencias antes de ativar.'
                    );
                  });
                }}
              >
                Restaurar como inativa
              </DSButton>
            </details>
          ))}

          {adm12Health && (
            <pre className="overflow-auto text-xs">
              {adm12Health}
            </pre>
          )}
        </div>

        {section === 'inactive' && (
          <div className="space-y-3">
            <DSButton
              type="button"
              className={action}
              disabled={busy}
              onClick={() => void run(loadInactiveQuestions)}
            >
              Carregar questões inativas
            </DSButton>

            <p className="text-sm">
              Questões inativas não devem aparecer nas sessões de estudo.
            </p>

            {inactiveQuestions.map(question => (
              <div
                key={question.id}
                className="rounded-lg border border-sky-400/20 p-3 space-y-2"
              >
                <p className="text-xs">{question.subject}</p>

                <p className="whitespace-pre-wrap">
                  {question.prompt || question.full_text}
                </p>

                <DSButton
                  type="button"
                  className={action}
                  disabled={busy}
                  onClick={() => void run(async () => {
                    const options = question.payload?.options ?? [];
                    const index = question.payload?.correctIndex;

                    if (
                      question.payload?.answerConfirmed !== true ||
                      !Number.isInteger(index) ||
                      Number(index) < 0 ||
                      Number(index) >= options.length
                    ) {
                      throw new Error(
                        'Confirme o gabarito antes da reativação.'
                      );
                    }

                    if (!await uiConfirm(
                      'Reativar esta questão no banco de estudos?'
                    )) return;

                    const {data,error} = await supabase
                      .from('questions')
                      .update({active:true})
                      .eq('id',question.id)
                      .eq('active',false)
                      .select()
                      .single();

                    if (error || !data) {
                      throw new Error(
                        error?.message || 'Questão não atualizada.'
                      );
                    }

                    onUpdated?.(data as Question);
                    await loadInactiveQuestions();
                    setFeedback('Questão reativada.');
                  })}
                >
                  Reativar questão
                </DSButton>
              </div>
            ))}
          </div>
        )}

        {section === 'bank' && <>
          <div className="grid gap-2 md:grid-cols-3">
            <DSInput className={field} placeholder="Buscar questoes"
              value={search} onChange={e => setSearch(e.target.value)} />

            <DSSelect className={field} value={subject}
              onChange={e => setSubject(e.target.value)}>
              <option value="">Todas as materias</option>
              {subjects.map(s => <option key={s.id}>{s.name}</option>)}
            </DSSelect>

            <DSSelect className={field} value={status}
              onChange={e => setStatus(e.target.value)}>
              <option value="">Todos os gabaritos</option>
              <option value="confirmed">Confirmados</option>
              <option value="pending">Pendentes</option>
            </DSSelect>
          </div>

          <p className="text-xs text-slate-300">
            {filtered.length} encontradas | {selected.length} selecionadas
          </p>

          <div className="flex flex-wrap gap-2">
            <DSButton type="button" className={action}
              onClick={() => setSelected(filtered.map(q => q.id))}>
              Selecionar filtradas
            </DSButton>
            <DSButton type="button" className={action}
              onClick={() => setSelected([])}>
              Limpar selecao
            </DSButton>
          </div>

          <div className="max-h-80 overflow-auto space-y-2">
            {filtered.map(q => (
              <label key={q.id} className="flex gap-2 border-b border-slate-700 p-2 text-sm">
                <DSInput type="checkbox" checked={selected.includes(q.id)}
                  onChange={e => setSelected(previous =>
                    e.target.checked ? [...previous, q.id] :
                      previous.filter(id => id !== q.id)
                  )} />
                <span>
                  <strong>{q.subject}</strong>
                  <span className="block text-slate-300">
                    {(q.prompt || q.full_text || '').slice(0, 200)}
                  </span>
                </span>
              </label>
            ))}
          </div>

          <div className="grid gap-2 md:grid-cols-3">
            <DSSelect className={field} value={newSubject}
              onChange={e => setNewSubject(e.target.value)}>
              <option value="">Materia de destino</option>
              {subjects.map(s => <option key={s.id}>{s.name}</option>)}
            </DSSelect>
            <DSInput className={field} placeholder="Tema"
              value={newTopic} onChange={e => setNewTopic(e.target.value)} />
            <DSInput className={field} placeholder="Subtopico"
              value={newSubtopic} onChange={e => setNewSubtopic(e.target.value)} />
          </div>

          <DSButton type="button" className={action}
            disabled={busy || !ready || !selected.length}
            onClick={async () => {
              if (!await uiConfirm(
                'Reclassificar ' + selected.length +
                ' questoes? Tema e subtopico serao substituidos.'
              )) return;

              void run(() => updateClassification(selected, {
                subject: newSubject,
                topic: newTopic.trim(),
                subtopic: newSubtopic.trim()
              }));
            }}>
            Aplicar classificacao em lote
          </DSButton>
        </>}

        {section === 'hierarchy' && hierarchy.map(([name, themes]) => (
          <details key={name} className="border-b border-slate-700 p-2">
            <summary className="cursor-pointer font-semibold">{name}</summary>
            {[...themes.entries()].map(([theme, subtopics]) => (
              <details key={theme} className="ml-4 p-2">
                <summary className="cursor-pointer">{theme}</summary>
                {[...subtopics].map(sub => (
                  <p key={sub} className="ml-4 text-sm text-slate-300">{sub}</p>
                ))}
              </details>
            ))}
          </details>
        ))}

        {section === 'references' && current && <>
          <DSSelect className={field} value={referenceId}
            onChange={e => setReferenceId(e.target.value)}>
            <option value="">Referencia legislativa complementar</option>
            {laws.filter(law => !law.is_revoked).map(law => (
              <option key={law.id} value={law.id}>
                {law.titulo_lei} - {law.numero_artigo}
              </option>
            ))}
          </DSSelect>

          <DSButton type="button" className={action}
            disabled={!ready || busy} onClick={addReference}>
            Adicionar referencia
          </DSButton>

          {(store.references[current.id] || []).map(id => {
            const law = laws.find(item => item.id === id);

            return (
              <div key={id} className="flex justify-between gap-2 text-sm">
                <span>{law ? law.titulo_lei + ' - ' + law.numero_artigo : id}</span>
                <DSButton type="button" className="ds-control-action ds-control-danger"
                  onClick={() => {
                    try {
                      persist({
                        ...store,
                        references: {
                          ...store.references,
                          [current.id]: (store.references[current.id] || [])
                            .filter(item => item !== id)
                        }
                      });
                    } catch (error) { setFeedback(String(error)); }
                  }}>
                  Remover
                </DSButton>
              </div>
            );
          })}
        </>}

        {section === 'duplicates' && <>
          <p className="text-sm">
            {duplicateGroups.length} grupos de possiveis duplicidades textuais.
          </p>

          {duplicateGroups.map((group, index) => (
            <details key={index} className="border-b border-slate-700 p-2">
              <summary className="cursor-pointer">
                Grupo {index + 1} - {group.length} questoes
              </summary>

              {group.map(q => (
                <div key={q.id} className="p-2 text-sm">
                  <p>{q.prompt || q.full_text}</p>
                  <p className="text-xs text-slate-400">
                    {q.subject} | {q.id}
                  </p>
                  <DSButton type="button" className={action}
                    onClick={() => {
                      chooseQuestion(q);
                      setSection('bank');
                    }}>
                    Conferir
                  </DSButton>
                </div>
              ))}
            </details>
          ))}
        </>}

        {section === 'drafts' && <>
          <h3>Rascunhos de importação</h3>
          <p className="text-sm">
            Os rascunhos remotos aparecem na área de sincronização acima.
            Registros encontrados: {remoteDrafts.length}.
          </p>

          <DSButton
            type="button"
            className={action}
            disabled={busy}
            onClick={() => void run(async () => {
              const rows = await listRemoteImportDrafts(userId);
              setRemoteDrafts(rows);
              setDraftStatus(
                rows.length
                  ? 'Rascunhos remotos carregados.'
                  : 'Nenhum rascunho remoto ativo.'
              );
            })}
          >
            Atualizar rascunhos remotos
          </DSButton>

          <h3>Rascunhos textuais locais</h3>
          <DSInput className={field} placeholder="Nome do rascunho"
            value={draftTitle} onChange={e => setDraftTitle(e.target.value)} />

          <DSTextarea className={field} rows={8}
            placeholder="Enunciado, alternativas, gabarito e observações"
            value={draftText} onChange={e => setDraftText(e.target.value)} />

          <DSButton type="button" className={action}
            disabled={!ready || busy} onClick={saveDraft}>
            Salvar rascunho
          </DSButton>

          {store.drafts.map(draft => (
            <div key={draft.id} className="flex flex-wrap items-center gap-2 border-b border-slate-700 p-2">
              <span className="flex-1">{draft.title}</span>

              <DSButton type="button" className={action}
                onClick={() => {
                  setDraftId(draft.id);
                  setDraftTitle(draft.title);
                  setDraftText(draft.text);
                }}>
                Retomar
              </DSButton>

              <DSButton type="button" className="ds-control-action ds-control-danger"
                onClick={async () => {
                  if (!await uiConfirm('Excluir este rascunho local?')) return;

                  try {
                    persist({
                      ...store,
                      drafts: store.drafts.filter(item => item.id !== draft.id)
                    });
                  } catch (error) { setFeedback(String(error)); }
                }}>
                Excluir
              </DSButton>
            </div>
          ))}
        </>}

        {section === 'history' && <>
          <p className="text-sm">
            Histórico local das classificações alteradas nesta central.
          </p>

          {store.history.map(snapshot => (
            <details key={snapshot.id} className="border-b border-slate-700 p-2">
              <summary className="cursor-pointer">
                {new Date(snapshot.date).toLocaleString('pt-BR')} -
                {' '}{snapshot.question.subject}
              </summary>

              <p className="text-sm">{snapshot.question.prompt}</p>
              <p className="text-xs text-slate-400">
                {snapshot.question.topic} / {snapshot.question.subtopic}
              </p>

              <DSButton type="button" className={action}
                disabled={busy || !ready}
                onClick={async () => {
                  if (!await uiConfirm('Restaurar classificacao anterior?')) return;

                  void run(() => updateClassification(
                    [snapshot.question.id],
                    {
                      subject: snapshot.question.subject,
                      topic: snapshot.question.topic || '',
                      subtopic: snapshot.question.subtopic || ''
                    }
                  ));
                }}>
                Restaurar classificacao
              </DSButton>
            </details>
          ))}
        </>}

        {section === 'ai' && current && <>
          <p className="text-sm">
            Analise consultiva. Nenhum gabarito sera substituido automaticamente.
          </p>

          <DSButton type="button" className={action}
            disabled={busy || !ready}
            onClick={() => void run(analyzeCurrent)}>
            {busy ? 'Aguarde...' : 'Analisar com LEX'}
          </DSButton>

          {(aiResult || store.audits[current.id]) && (
            <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words text-xs">
              {aiResult || store.audits[current.id]}
            </pre>
          )}
        </>}

        {section === 'edict' && <>
          <DSButton type="button" className={action}
            disabled={busy || !ready}
            onClick={() => void run(loadEdictTopics)}>
            Carregar topicos dos editais
          </DSButton>

          <DSSelect className={field} value={topicId}
            onChange={e => setTopicId(e.target.value)}>
            <option value="">Selecionar topico</option>

            {topics.filter(topic =>
              !current ||
              normalize(topic.subject_name) === normalize(current.subject)
            ).map(topic => (
              <option key={topic.id} value={topic.id}>
                {topic.subject_name} - {topic.title}
              </option>
            ))}
          </DSSelect>

          <DSButton type="button" className={action}
            disabled={busy || !ready || !current || !topicId}
            onClick={() => void run(linkEdict)}>
            Vincular questao ao edital
          </DSButton>
        </>}

        {section === 'validation' && <>
          <div className="grid gap-2 text-sm md:grid-cols-3">
            <p>Questoes: {bank.length}</p>
            <p>Confirmadas: {bank.filter(q => q.payload?.answerConfirmed === true).length}</p>
            <p>Pendentes: {bank.filter(q => q.payload?.answerConfirmed !== true).length}</p>
            <p>Duplicidades: {duplicateGroups.length}</p>
            <p>Rascunhos: {store.drafts.length}</p>
            <p>Versoes locais: {store.history.length}</p>
          </div>

          <DSButton type="button" className={action} onClick={exportReport}>
            Exportar relatorio de integridade
          </DSButton>
        </>}
      </>}
    </DS9SectionBox>
  );
}
