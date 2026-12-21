import React, { useState } from "react";

interface ChatProps {
  questionId?: string | null;
  subjectName?: string | null;
  onSend: (message: string) => void;
}

const QUICK_COMMANDS = [
  "LEX, EXPLICAR",
  "LEX, APROFUNDAR",
  "LEX, MODO LÚDICO",
  "LEX, COMPARAR",
  "LEX, LEI SECA",
  "LEX, CORRIGIR",
];

export const LexQuestionChat: React.FC<ChatProps> = ({ onSend }) => {
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<Array<{ role: "user" | "assistant"; text: string }>>([]);

  const handleSend = () => {
    const trimmed = prompt.trim();
    if (!trimmed) return;

    setMessages((prev) => [...prev, { role: "user", text: trimmed }]);
    onSend(trimmed);
    setPrompt("");
  };

  const handleQuickCommand = (cmd: string) => {
    setPrompt(cmd);
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-slate-700/60 bg-slate-900/70 p-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-100">
          Lex Professor · Chat da Questão
        </span>
        <span className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300">
          Comandos rápidos ativos
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {QUICK_COMMANDS.map((cmd) => (
          <button
            key={cmd}
            type="button"
            onClick={() => handleQuickCommand(cmd)}
            className="rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            {cmd}
          </button>
        ))}
      </div>

      {messages.length > 0 && (
        <div className="max-h-60 space-y-2 overflow-y-auto rounded-lg bg-slate-950/60 p-3 text-sm">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={msg.role === "user" ? "text-right text-sky-300" : "text-left text-slate-200"}
            >
              {msg.text}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <textarea
          rows={5}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Pergunte ao Lex Professor ou digite um comando (ex.: LEX, MODO LÚDICO)..."
          className="w-full resize-y rounded-lg border border-slate-600 bg-slate-950/80 p-3 text-sm text-slate-100 placeholder-slate-400 focus:border-sky-500 focus:outline-none h-36 min-h-[140px] py-3"
        />

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSend}
            className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500"
          >
            Enviar
          </button>
        </div>
      </div>
    </div>
  );
};
