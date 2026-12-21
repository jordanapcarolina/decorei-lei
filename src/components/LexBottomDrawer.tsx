import React, { useEffect, useState } from 'react';
import { canUseLexTutor } from '../services/lexStudiumService';
import type { LexChatMessage, LexQuestionContext } from '../types/lexStudium';
import { LexTutorPanel } from './LexTutorPanel';

interface LexBottomDrawerProps {
  context: LexQuestionContext;
  messages: LexChatMessage[];
  onAppendMessages: (newMessages: LexChatMessage[]) => void;
}

export const LexBottomDrawer: React.FC<LexBottomDrawerProps> = ({
  context,
  messages,
  onAppendMessages,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    window.addEventListener('lex-tutor:open', handleOpen);
    return () => window.removeEventListener('lex-tutor:open', handleOpen);
  }, []);
  const unlocked = canUseLexTutor(context);

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-700 bg-slate-950/95 backdrop-blur">
      <div className="mx-auto max-w-5xl px-4 py-2 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <span className="font-semibold text-indigo-400">LEX STUDIUM</span>
          <span>·</span>
          <span>
            {unlocked
              ? 'Pronto para tirar dúvidas na hora'
              : 'Disponível após responder (ou após encerrar simulado em modo prova)'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="rounded-md border border-slate-600 bg-slate-800 px-3 py-1 text-xs font-medium text-white hover:bg-slate-700"
        >
          {isOpen ? 'Fechar aba' : 'Abrir tutor'}
        </button>
      </div>

      {isOpen && (
        <div className="mx-auto max-w-5xl px-4 pb-4 pt-1">
          <LexTutorPanel
            context={context}
            messages={messages}
            onAppendMessages={onAppendMessages}
          />
        </div>
      )}
    </div>
  );
};
