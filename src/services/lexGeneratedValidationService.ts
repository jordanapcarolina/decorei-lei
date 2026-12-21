import { analyzeQuestionWithLex } from './lexStudiumService';
import type { LexGeneratedQuestion } from './lexStudiumService';
export async function validateGeneratedQuestion(q:LexGeneratedQuestion){
 const {analysis}=await analyzeQuestionWithLex({statement:q.statement,options:q.options,subject:q.subject});
 const confirmed=analysis.isConfirmed===true && analysis.confidence==='alta' && analysis.correctLetter===String.fromCharCode(65+q.suggestedCorrectIndex) && Boolean(analysis.legalBasis?.trim());
 return {confirmed, explanation:analysis.generalExplanation+'\n'+analysis.legalBasis};
}
