import { useState } from 'react';
import { LexBottomDrawer } from './LexBottomDrawer';
import type { LexChatMessage, LexQuestionContext } from '../types/lexStudium';

interface LexTutorBubbleProps {
  context: LexQuestionContext | null;
  messages: LexChatMessage[];
  onAppendMessages: (newMessages: LexChatMessage[]) => void;
  defaultExpanded?: boolean;
  defaultPlacement?: 'below' | 'side';
}

export function LexTutorBubble({
  context,
  messages,
  onAppendMessages,
  defaultExpanded = false,
  defaultPlacement = 'below',
}: LexTutorBubbleProps) {
  const [expanded, setExpanded] = useState<boolean>(defaultExpanded);
  const [placement, setPlacement] = useState<'below' | 'side'>(defaultPlacement);
  const [quickCommand, setQuickCommand] = useState<string>('');

  if (!context) {
    return null;
  }

  const sendCommand = (cmdText: string) => {
    const clean = cmdText.trim();
    if (!clean) return;
    setExpanded(true);
    setQuickCommand('');
    onAppendMessages([
      {
        id: `lex-user-${Date.now()}`,
        role: 'user',
        content: clean,
        createdAt: new Date().toISOString(),
      },
    ]);
  };

  return (
    <div
      className={
        placement === 'side'
          ? 'bg-slate-900 text-slate-100 border border-indigo-500/40 rounded-2xl p-4 shadow-lg space-y-3'
          : 'bg-slate-900 text-slate-100 border border-indigo-500/40 rounded-2xl p-4 shadow-lg space-y-3 mt-4'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex items-center gap-2.5 text-left cursor-pointer"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
            LEX
          </span>
          <div>
            <div className="text-sm font-bold text-white">
              Tutor LEX · {context.subject || 'Questão em foco'}
            </div>
            <div className="text-xs text-slate-300">
              {expanded
                ? 'Expandido — tire dúvidas, peça lei seca ou modo lúdico'
                : 'Clique na nuvem para expandir e tirar dúvidas sobre esta questão'}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setPlacement((prev) => (prev === 'below' ? 'side' : 'below'))}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
          >
            {placement === 'below' ? 'Posição: Abaixo' : 'Posição: Ao lado'}
          </button>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold cursor-pointer"
          >
            {expanded ? 'Recolher' : 'Expandir'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {['LEX, EXPLICAR', 'LEX, LEI SECA', 'LEX, MODO LÚDICO', 'LEX, CORRIGIR'].map((cmd) => (
          <button
            key={cmd}
            type="button"
            onClick={() => sendCommand(cmd)}
            className="ds-control-aux bg-indigo-950/90 hover:bg-indigo-900 text-indigo-200 border border-indigo-500/30 cursor-pointer"
          >
            {cmd}
          </button>
        ))}
      </div>

      {expanded && (
        <div className="space-y-3 pt-1">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendCommand(quickCommand);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={quickCommand}
              onChange={(e) => setQuickCommand(e.target.value)}
              placeholder="Digite sua dúvida ou comando LEX..."
              className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white placeholder:text-slate-400"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
            >
              Perguntar
            </button>
          </form>

          <LexBottomDrawer
            context={context}
            messages={messages}
            onAppendMessages={onAppendMessages}
          />
        </div>
      )}
    </div>
  );
}
