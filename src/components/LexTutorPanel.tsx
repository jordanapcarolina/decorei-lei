import React, { useState } from 'react';
import { askLexStudium, canUseLexTutor } from '../services/lexStudiumService';
import type { LexChatMessage, LexQuestionContext } from '../types/lexStudium';

interface LexTutorPanelProps {
  context: LexQuestionContext;
  messages: LexChatMessage[];
  onAppendMessages: (newMessages: LexChatMessage[]) => void;
}

const QUICK_COMMANDS = [
  'LEX, EXPLICAR',
  'LEX, APROFUNDAR',
  'LEX, MODO LÚDICO',
  'LEX, COMPARAR',
  'LEX, LEI SECA',
  'LEX, CORRIGIR',
];

export const LexTutorPanel: React.FC<LexTutorPanelProps> = ({
  context,
  messages,
  onAppendMessages,
}) => {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const unlocked = canUseLexTutor(context);

  async function handleSend(promptText: string) {
    const trimmed = promptText.trim();
    if (!trimmed || loading || !unlocked) return;

    const userMsg: LexChatMessage = {
      id: `${Date.now()}-u`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    onAppendMessages([userMsg]);
    setInput('');
    setLoading(true);

    try {
      const result = await askLexStudium({
        context,
        history: [...messages, userMsg],
        userMessage: trimmed,
      });

      const assistantMsg: LexChatMessage = {
        id: `${Date.now()}-a`,
        role: 'assistant',
        content: result.reply,
        providerUsed: result.providerUsed,
        createdAt: new Date().toISOString(),
      };

      onAppendMessages([assistantMsg]);
    } finally {
      setLoading(false);
    }
  }

  if (!unlocked) {
    return (
      <div className="rounded-lg border border-slate-700 bg-slate-900/60 p-4 text-sm text-slate-300">
        <strong>LEX STUDIUM:</strong> disponível após responder à questão (e, em simulados no modo prova, após encerrar a prova).
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-700 bg-slate-900 p-4 text-slate-100 space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-sm tracking-wide">LEX STUDIUM</span>
        <span className="text-xs text-slate-400">
          {context.mode.toUpperCase()}
          {context.simuladoSubmode ? ` · ${context.simuladoSubmode}` : ''}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {QUICK_COMMANDS.map((cmd) => (
          <button
            key={cmd}
            type="button"
            disabled={loading}
            onClick={() => handleSend(cmd)}
            className="rounded-md border border-slate-600 bg-slate-800 px-2.5 py-1 text-xs hover:bg-slate-700 disabled:opacity-50"
          >
            {cmd}
          </button>
        ))}
      </div>

      <div className="max-h-72 overflow-y-auto space-y-2 rounded-lg bg-slate-950/70 p-3 text-sm">
        {messages.length === 0 ? (
          <p className="text-slate-400">
            Escolha um comando rápido ou digite sua dúvida sobre a questão, alternativas ou lei seca.
          </p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-lg p-2.5 whitespace-pre-line ${
                m.role === 'user'
                  ? 'bg-indigo-950/70 border border-indigo-800/60 ml-6'
                  : 'bg-slate-800/80 border border-slate-700/60 mr-6'
              }`}
            >
              <div className="text-[11px] text-slate-400 mb-1">
                {m.role === 'user' ? 'Você' : `LEX STUDIUM (${m.providerUsed ?? 'gemini'})`}
              </div>
              {m.content}
            </div>
          ))
        )}
        {loading && <p className="text-xs text-slate-400">Consultando LEX STUDIUM...</p>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend(input);
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          placeholder="Digite sua dúvida sobre a questão..."
          className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          Enviar
        </button>
      </form>
    </div>
  );
};
