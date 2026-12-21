import { StatusIndicator as DS11StatusIndicator } from "../ui/designSystem";
import { Button as DS9Button } from "../ui/designSystem";
export interface SessionSummaryData {
  sourceLabel: 'Estudar' | 'Revisar' | 'Simulados';
  answeredCount: number;
  correctCount: number;
  xpEarned: number;
  slowQuestionsCount: number;
}

interface SessionSummaryModalProps {
  summary: SessionSummaryData | null;
  onClose: () => void;
}

function evaluatePerformance(correct: number, total: number): {
  label: string;
  message: string;
  badgeClass: string;
} {
  if (total <= 0) {
    return {
      label: 'Sessão encerrada',
      message: 'Nenhuma questão respondida neste bloco.',
      badgeClass: 'bg-sky-950/65 text-white border-sky-400/20',
    };
  }

  // Escala direta quando h? 10 quest?es (10 = Muito bom, 8 = Bom, 5 = Regular, <5 = Melhore)
  // e proporcional para qualquer outra quantidade de quest?es.
  const scaledToTen = total === 10 ? correct : (correct / total) * 10;

  if (scaledToTen >= 10) {
    return {
      label: 'Muito bom',
      message: `Excelente domínio: ${correct} de ${total} acertos.`,
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  if (scaledToTen >= 8) {
    return {
      label: 'Bom',
      message: `Ótimo ritmo: ${correct} de ${total} acertos.`,
      badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    };
  }
  if (scaledToTen >= 5) {
    return {
      label: 'Regular',
      message: `Base formada: ${correct} de ${total} acertos. Vale revisar os pontos de atenção.`,
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  return {
    label: 'Melhore',
    message: `${correct} de ${total} acertos. Foque na lei seca e nos erros deste bloco.`,
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  };
}

export function SessionSummaryModal({ summary, onClose }: SessionSummaryModalProps) {
  if (!summary) return null;

  const evalResult = evaluatePerformance(summary.correctCount, summary.answeredCount);

  return (
    <div className="fixed inset-0 z-50 bg-blue-600/50 flex items-center justify-center p-4">
      <div className="bg-[#0b1833]/80 rounded-2xl border border-sky-400/20 max-w-md w-full p-6 space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-sky-200/75">
              Resumo da sessão • {summary.sourceLabel}
            </div>
            <h3 className="text-xl font-bold text-white mt-0.5">{evalResult.label}</h3>
          </div>
          <DS11StatusIndicator
            className={`text-xs font-semibold px-3 py-1 rounded-full border ${evalResult.badgeClass}`}
          >
            +{summary.xpEarned} XP
          </DS11StatusIndicator>
        </div>

        <p className="text-sm text-sky-50">{evalResult.message}</p>

        <div className="grid grid-cols-2 gap-3 bg-[#081226]/70 border border-sky-400/20 rounded-xl p-3.5 text-xs">
          <div>
            <div className="text-sky-200/75">Acertos no bloco</div>
            <div className="text-base font-bold text-white">
              {summary.correctCount}/{summary.answeredCount}
            </div>
          </div>
          <div>
            <div className="text-sky-200/75">Demora / Atenção</div>
            <div className="text-base font-bold text-white">
              {summary.slowQuestionsCount} {summary.slowQuestionsCount === 1 ? 'questão' : 'questões'}
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <DS9Button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer"
          >
            Concluir e fechar
          </DS9Button>
        </div>
      </div>
    </div>
  );
}
