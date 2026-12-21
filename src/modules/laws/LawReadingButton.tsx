import { Button as DSButton } from "../../components/ui/designSystem";
import { useEffect,useState } from 'react';
import { supabase } from '../../services/supabaseClient';

interface Props {
  articleId: string;
  revoked?: boolean;
}

export function LawReadingButton({
  articleId,
  revoked
}:Props) {
  const [read,setRead] = useState(false);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');

  useEffect(() => {
    let active = true;

    setRead(false);
    setLoading(true);
    setError('');

    async function load() {
      try {
        const {data:auth} = await supabase.auth.getUser();

        if (!auth.user) return;

        const {data,error} = await supabase
          .from('gamification_xp_events')
          .select('id')
          .eq('user_id',auth.user.id)
          .eq('event_key',`law_reading:${articleId}`)
          .maybeSingle();

        if (error) throw error;

        if (active) setRead(Boolean(data));
      } catch(e) {
        if (active) {
          setError(String(
            (e as {message?:string})?.message ?? e
          ));
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    if (articleId && !revoked) void load();

    return () => {active = false;};
  },[articleId,revoked]);

  useEffect(() => {
    function synchronize(event:Event) {
      const detail = (event as CustomEvent).detail;

      if (detail?.articleId === articleId) {
        setRead(true);
      }
    }

    window.addEventListener(
      'decorei:law-reading',
      synchronize
    );

    return () => window.removeEventListener(
      'decorei:law-reading',
      synchronize
    );
  },[articleId]);

  async function registerReading() {
    if (busy || read || revoked || !articleId) return;

    setBusy(true);
    setError('');

    try {
      const {data,error} = await supabase.rpc(
        'register_law_reading_v1',
        {p_article_id:articleId}
      );

      if (error) throw error;

      if (data?.ok !== true) {
        throw new Error('Leitura nao confirmada.');
      }

      setRead(true);

      window.dispatchEvent(
        new CustomEvent('decorei:law-reading',{
          detail:{articleId}
        })
      );

      window.dispatchEvent(
        new Event('decorei:gamification-refresh')
      );

    } catch(e) {
      setError(String(
        (e as {message?:string})?.message ?? e
      ));
    } finally {
      setBusy(false);
    }
  }

  if (!articleId || revoked) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <DSButton
        type="button"
        disabled={loading || busy || read}
        onClick={()=>void registerReading()}
        className="rounded border border-sky-400/15 px-2 py-1 text-xs text-sky-200 hover:bg-sky-900/30 disabled:opacity-60"
      >
        {loading
          ? 'Consultando leitura...'
          : busy
            ? 'Registrando...'
            : read
              ? 'Leitura registrada'
              : 'Marcar como lido'}
      </DSButton>

      {error && (
        <span role="alert" className="text-xs text-amber-300">
          {error}
        </span>
      )}
    </div>
  );
}