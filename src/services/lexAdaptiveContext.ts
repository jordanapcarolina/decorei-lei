import type { LexChatMessage } from '../types/lexStudium';

// LEX_ADAPTIVE_CONTEXT_V1

export function estimateContextTokens(text: string) {
  return Math.ceil(text.length / 3);
}

export function selectAdaptiveHistory(
  messages: LexChatMessage[],
  budget = 12000
): LexChatMessage[] {
  if (budget <= 0) return [];
  const selected: LexChatMessage[] = [];
  let used = 0;

  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    const cost = estimateContextTokens(message.content) + 12;

    if (used + cost > budget) {
      if (!selected.length && budget > 100) {
        selected.unshift({
          ...message,
          content:
            '[Mensagem anterior parcialmente recuperada]\n' +
            message.content.slice(-Math.max(0,(budget-50)*3))
        });
      }
      break;
    }

    selected.unshift(message);
    used += cost;
  }

  return selected;
}

// LEX_CONTEXT_BUDGET_V1

export const LEX_CONTEXT_BUDGET = {
  targetInputTokens:24000,
  recentHistoryTokens:12000,
  supplementalTokens:7000,
  instructionReserve:2500
} as const;

type ContextSection = {
  name:string;
  content:string;
};

export function composeBudgetedContext(
  question:string,
  sections:ContextSection[]
) {
  const accepted:string[]=[];
  const omitted:string[]=[];

  let used=0;

  const available=Math.max(
    0,
    Math.min(
      LEX_CONTEXT_BUDGET.supplementalTokens,
      LEX_CONTEXT_BUDGET.targetInputTokens
        - LEX_CONTEXT_BUDGET.instructionReserve
        - estimateContextTokens(question)
        - 6000
    )
  );

  for(const section of sections){
    if(!section.content.trim())continue;

    const cost=estimateContextTokens(section.content);

    if(used+cost>available){
      omitted.push(section.name);
      continue;
    }

    accepted.push(section.content);
    used+=cost;
  }

  const notice=omitted.length
    ? '\n\nContexto auxiliar parcialmente selecionado. '
      +'Nao enviado por limite de contexto: '
      +omitted.join(', ')
      +'. Nao afirme ter consultado esses dados integralmente.'
    : '';

  return question+accepted.join('')+notice;
}

export function calculateHistoryBudget(
  userMessage:string,
  context:unknown,
  systemPrompt:string
) {
  const estimatedFixed=
    estimateContextTokens(userMessage)
    +estimateContextTokens(JSON.stringify(context??null))
    +estimateContextTokens(systemPrompt)
    +512;

  return Math.max(
    0,
    Math.min(
      LEX_CONTEXT_BUDGET.recentHistoryTokens,
      LEX_CONTEXT_BUDGET.targetInputTokens-estimatedFixed
    )
  );
}