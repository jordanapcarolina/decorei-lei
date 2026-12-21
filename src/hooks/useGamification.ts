import { useCallback,useEffect,useRef,useState } from 'react';
import {
  loadGamification,
  type GamificationData
} from '../services/gamificationService';

export function useGamification(
  userId: string | undefined,
  revision: number
) {
  const [state,setState] = useState<{
    userId:string;
    data:GamificationData;
  } | null>(null);

  const [error,setError] = useState('');
  const [loading,setLoading] = useState(false);
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    if (!userId) return;

    const request = ++generation.current;

    setLoading(true);
    setError('');

    try {
      const data = await loadGamification(userId);

      if (request === generation.current) {
        setState({userId,data});
      }
    } catch (e) {
      if (request === generation.current) {
        setError(
          e instanceof Error
            ? e.message
            : String((e as {message?:string})?.message ?? e)
        );
      }
    } finally {
      if (request === generation.current) {
        setLoading(false);
      }
    }
  },[userId]);

  useEffect(() => {
    void refresh();

    return () => {
      generation.current++;
    };
  },[refresh,revision]);

  useEffect(() => {
    const handler = () => {
      void refresh();
    };

    window.addEventListener(
      'decorei:gamification-refresh',
      handler
    );

    return () => window.removeEventListener(
      'decorei:gamification-refresh',
      handler
    );
  },[refresh]);

  // GAM05_I_REFRESH_V1

  useEffect(() => {

    if (!userId) return;

    const update = () => {
      void refresh();
    };

    const visibility = () => {
      if (document.visibilityState === 'visible') {
        update();
      }
    };

    window.addEventListener('online',update);

    document.addEventListener(
      'visibilitychange',
      visibility
    );

    return () => {

      window.removeEventListener('online',update);

      document.removeEventListener(
        'visibilitychange',
        visibility
      );

    };

  },[userId,refresh]);

  return {
    data:state?.userId === userId ? state?.data ?? null : null,
    loading,
    error,
    refresh
  };
}