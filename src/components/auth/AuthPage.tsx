import { Button as DS9Button, Input as DS9Input } from "../ui/designSystem";
import { useState } from 'react';
import { supabase, isSupabaseConfigured } from '../../services/supabaseClient';

interface AuthPageProps {
  onAuthenticated?: () => void;
}

export function AuthPage({ onAuthenticated }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
setErrorMsg('');
setMessage('');

if (!isSupabaseConfigured) {
  setErrorMsg(
    'Supabase não configurado. Verifique as variáveis de ambiente do projeto.'
  );
  return;
}

    if (!isSupabaseConfigured) {
      setErrorMsg('Configuração do Supabase ausente. Verifique o arquivo .env e reinicie o servidor (npm run dev).');
      return;
    }

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setErrorMsg('Informe e-mail e senha.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) {
          setErrorMsg(`Falha no login: ${error.message}`);
          return;
        }
        onAuthenticated?.();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
        });
        if (error) {
          setErrorMsg(`Falha no cadastro: ${error.message}`);
          return;
        }
        if (data.session) {
          onAuthenticated?.();
        } else {
          setMessage(
            'Conta criada! Confira seu e-mail para confirmar o cadastro (se a confirmação por e-mail estiver ativa no Supabase) e depois faça login.'
          );
        }
      }
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      setErrorMsg(`Erro inesperado: ${text}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen text-white bg-[#081226]/70 flex items-center justify-center p-4" style={{ background: 'linear-gradient(125deg, #040811 0%, #071329 48%, #163469 100%)' }}>
      <div className="w-full max-w-md bg-[#0b1833]/80 rounded-2xl border border-sky-400/20 p-6 space-y-5 shadow-sm">
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-white">Decorei-Lei</h1>
          <p className="text-sm text-sky-100/85">
            {mode === 'login'
              ? 'Entre com seu e-mail e senha para acessar seus estudos.'
              : 'Crie sua conta para salvar progresso e gerenciar questões.'}
          </p>
        </div>

        {!isSupabaseConfigured && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
            Atenção: variáveis <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> não detectadas no ambiente atual.
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 bg-sky-950/65 p-1 rounded-xl text-sm font-medium">
          <DS9Button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg('');
              setMessage('');
            }}
            className={`py-2 rounded-lg cursor-pointer transition-colors ${
              mode === 'login' ? 'bg-[#0b1833]/80 text-white shadow-xs' : 'text-sky-100/85'
            }`}
          >
            Entrar
          </DS9Button>
          <DS9Button
            type="button"
            onClick={() => {
              setMode('signup');
              setErrorMsg('');
              setMessage('');
            }}
            className={`py-2 rounded-lg cursor-pointer transition-colors ${
              mode === 'signup' ? 'bg-[#0b1833]/80 text-white shadow-xs' : 'text-sky-100/85'
            }`}
          >
            Cadastrar
          </DS9Button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          <label className="block space-y-1">
            <span className="font-medium text-white">E-mail</span>
            <DS9Input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seu@email.com"
              className="w-full border border-sky-400/20 rounded-lg px-3 py-2"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-white">Senha</span>
            <DS9Input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo de 6 caracteres"
              className="w-full border border-sky-400/20 rounded-lg px-3 py-2"
            />
          </label>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
              {errorMsg}
            </div>
          )}

          {message && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
              {message}
            </div>
          )}

          <DS9Button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
          >
            {loading
              ? 'Aguarde...'
              : mode === 'login'
                ? 'Entrar'
                : 'Criar conta'}
          </DS9Button>
        </form>
      </div>
    </div>
  );
}