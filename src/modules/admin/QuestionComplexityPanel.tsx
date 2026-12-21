import { Input as DS9Input, Textarea as DS9Textarea, Button as DS9Button } from "../../components/ui/designSystem";
import { useEffect,useState } from 'react';
import { Sparkles } from 'lucide-react';
import { supabase } from '../../services/supabaseClient';
import { analyzeQuestionWithLex } from '../../services/lexStudiumService';
import type { Question } from '../../types';

interface Props {
  question:Question;
}

const levels = [
  {value:1,label:'Muito fácil',xp:10},
  {value:2,label:'Fácil',xp:15},
  {value:3,label:'Intermediária',xp:20},
  {value:4,label:'Difícil',xp:30},
  {value:5,label:'Muito difícil',xp:40}
];

export function QuestionComplexityPanel({
  question
}:Props) {

  const [level,setLevel] = useState(3);
  const [reason,setReason] = useState('');
  const [source,setSource] = useState('');
  const [updatedAt,setUpdatedAt] = useState('');
  const [busy,setBusy] = useState(false);
  const [ready,setReady] = useState(false);
  const [message,setMessage] = useState('');

  const [suggestion,setSuggestion] = useState<{
    level:number;
    reason:string;
    provider:'groq'|'gemini';
  } | null>(null);

  const questionId = String(question.id);

  async function load() {

    const {data,error} = await supabase
      .from('questions')
      .select(
        'complexity,complexity_source,complexity_reason,complexity_updated_at'
      )
      .eq('id',questionId)
      .single();

    if (error) throw error;

    return data;
  }

  useEffect(() => {

    let active = true;

    void load().then(data => {

      if (!active) return;

      setLevel(Number(data.complexity ?? 3));
      setReason(String(data.complexity_reason ?? ''));
      setSource(String(data.complexity_source ?? ''));
      setUpdatedAt(String(data.complexity_updated_at ?? ''));
      setReady(true);

    }).catch(e => {

      if (active) {
        setMessage(String(e.message ?? e));
      }

    });

    return () => {active = false;};

  },[questionId]);

  async function classifyWithLex() {

    if (busy || !ready || source === 'manual') return;

    setBusy(true);
    setMessage('');
    setSuggestion(null);

    try {

      if (question.payload?.visualAssets?.length) {
        throw new Error(
          'Questão visual: utilize a conferência original ou a classificação manual.'
        );
      }

      if (
        question.payload?.supportTextId &&
        !question.payload?.supportText
      ) {
        throw new Error('Texto de apoio indisponível.');
      }

      const result = await analyzeQuestionWithLex({
        statement:[
          question.payload?.supportText,
          question.prompt || question.full_text
        ].filter(Boolean).join('\n\n'),
        options:question.payload?.options || [],
        subject:question.subject,
        banca:question.exam_board || question.banca || undefined
      });

      const value = Number(result.analysis.complexity);
      const explanation = String(
        result.analysis.complexityReason ?? ''
      ).trim();

      if (
        !Number.isInteger(value) ||
        value < 1 ||
        value > 5 ||
        explanation.length < 10 ||
        explanation.length > 2000
      ) {
        throw new Error(
          'O LEX não retornou uma classificação válida. Nenhum dado foi alterado.'
        );
      }

      setSuggestion({
        level:value,
        reason:explanation,
        provider:result.providerUsed
      });

      setMessage('Sugestão do LEX disponível para conferência.');

    } catch(e) {

      setMessage(String(
        (e as {message?:string})?.message ?? e
      ));

    } finally {

      setBusy(false);

    }
  }

  async function save(useLex:boolean) {

    if (busy || !ready) return;

    const value = useLex ? suggestion?.level : level;
    const explanation = (
      useLex ? suggestion?.reason : reason
    )?.trim();

    if (
      !value ||
      value < 1 ||
      value > 5 ||
      !explanation ||
      explanation.length < 10 ||
      explanation.length > 2000
    ) {
      setMessage('Informe uma justificativa de 10 a 2000 caracteres.');
      return;
    }

    setBusy(true);
    setMessage('');

    try {

      const result = useLex && suggestion

        ? await supabase.rpc(
            'set_lex_question_complexity_v1',
            {
              p_question_id:questionId,
              p_complexity:value,
              p_reason:explanation,
              p_provider:suggestion.provider
            }
          )

        : await supabase.rpc(
            'set_question_complexity_v1',
            {
              p_question_id:questionId,
              p_complexity:value,
              p_reason:explanation
            }
          );

      if (result.error) throw result.error;

      const data = await load();

      setLevel(Number(data.complexity ?? 3));
      setReason(String(data.complexity_reason ?? ''));
      setSource(String(data.complexity_source ?? ''));
      setUpdatedAt(String(data.complexity_updated_at ?? ''));
      setSuggestion(null);

      setMessage(
        Number(data.complexity) === value &&
        String(data.complexity_reason ?? '') === explanation &&
        String(data.complexity_source ?? '') ===
          (useLex
            ? 'lex_' + suggestion?.provider
            : 'manual')
          ? 'Classificação confirmada no banco.'
          : 'Classificação atual preservada.'
      );

      window.dispatchEvent(
        new Event('decorei:gamification-refresh')
      );

    } catch(e) {

      setMessage(String(
        (e as {message?:string})?.message ?? e
      ));

    } finally {

      setBusy(false);

    }
  }

  const sourceLabel =
    source === 'manual'
      ? 'Administrativa'
      : source === 'lex_groq'
        ? 'LEX — Groq'
        : source === 'lex_gemini'
          ? 'LEX — Gemini'
          : 'Preliminar';

  const button =
    'rounded-lg border border-sky-400/20 px-3 py-2 text-xs hover:bg-sky-900/20 disabled:opacity-50';

  return (

    <section className="rounded-lg border border-sky-400/20 p-3 space-y-3">

      <div className="flex flex-wrap justify-between gap-2">

        <strong className="text-sm">
          Complexidade jurídica
        </strong>

        <span className="text-xs opacity-70">
          {sourceLabel}
        </span>

      </div>

      <div className="grid gap-1">

        {levels.map(item => (

          <label
            key={item.value}
            className="flex items-center gap-2 text-sm"
          >

            <DS9Input
              type="radio"
              name={'complexity-'+questionId}
              checked={level === item.value}
              disabled={busy || !ready}
              onChange={()=>setLevel(item.value)}
            />

            <span className="flex-1">
              {item.value} — {item.label}
            </span>

            <span className="text-xs opacity-70">
              {item.xp} XP
            </span>

          </label>

        ))}

      </div>

      <label className="block text-xs">
        Justificativa da classificação
      </label>

      <DS9Textarea
        rows={3}
        value={reason}
        maxLength={2000}
        disabled={busy || !ready}
        onChange={e=>setReason(e.target.value)}
        className="w-full rounded-lg border border-sky-400/20 bg-transparent p-2 text-sm"
      />

      <div className="flex flex-wrap gap-2">

        <DS9Button
          type="button"
          className={button}
          disabled={busy || !ready || source === 'manual'}
          onClick={()=>void classifyWithLex()}
        >
          <Sparkles size={13} className="inline mr-1"/>
          Classificar com LEX
        </DS9Button>

        <DS9Button
          type="button"
          className={button}
          disabled={busy || !ready}
          onClick={()=>void save(false)}
        >
          Salvar classificação manual
        </DS9Button>

      </div>

      {suggestion && (

        <div className="rounded-lg border border-sky-400/20 p-3 space-y-2 text-sm">

          <strong>
            Sugestão LEX — {
              levels.find(l=>l.value===suggestion.level)?.label
            }
          </strong>

          <p>{suggestion.reason}</p>

          <DS9Button
            type="button"
            className={button}
            disabled={busy}
            onClick={()=>void save(true)}
          >
            Confirmar classificação LEX
          </DS9Button>

          <DS9Button
            type="button"
            className={button}
            disabled={busy}
            onClick={()=>setSuggestion(null)}
          >
            Descartar
          </DS9Button>

        </div>

      )}

      {source === 'manual' && (

        <p className="text-xs opacity-70">
          A classificação administrativa tem prioridade sobre a IA.
        </p>

      )}

      {updatedAt && (

        <p className="text-xs opacity-60">
          Atualizado em {
            new Date(updatedAt).toLocaleString('pt-BR')
          }
        </p>

      )}

      {message && (

        <p role="status" className="text-xs">
          {message}
        </p>

      )}

    </section>

  );
}