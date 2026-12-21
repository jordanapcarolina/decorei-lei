import type { Question } from '../types';

export function getQuestionOriginLabel(question:Question){
  switch(question.question_origin){
    case 'ai_generated':
      return 'Gerada no app · LEX STUDIUM';
    case 'official':
      return 'Questão oficial';
    case 'manual':
      return 'Questão autoral';
    case 'adapted':
      return 'Questão adaptada';
    default:
      return 'Origem não verificada';
  }
}

export function QuestionOrigin({question}:{question:Question}){
  if(question.question_origin!=='ai_generated')return null;

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-sky-300">
      <span>{getQuestionOriginLabel(question)}</span>
      {question.reference_board&&(
        <span className="text-slate-400">
          Estilo {question.reference_board}
        </span>
      )}
    </div>
  );
}