import type {PasswordStrengthEstimator,PasswordStrengthScore,PasswordStrengthState} from './password.types.js';
export type PasswordStrengthLabels=Partial<Record<PasswordStrengthScore|Exclude<PasswordStrengthState['status'],'ready'>,string>>;
export const passwordStrengthLabels=Object.freeze({0:'Очень слабый',1:'Слабый',2:'Средний',3:'Хороший',4:'Сильный',idle:'Введите пароль',pending:'Оцениваем…',error:'Оценка недоступна'});
export function passwordStrengthPresentation(state:PasswordStrengthState,labels?:PasswordStrengthLabels){
  const key=state.score??(state.status==='ready'?'idle':state.status);
  const level=state.score===null?0:Math.max(1,state.score);
  return {text:labels?.[key]??passwordStrengthLabels[key],level,ratio:level/4};
}
/** Browser-safe, lazy fallback. Applications may supply a worker-backed estimator. */
export const localPasswordEstimator:PasswordStrengthEstimator=async(value,context)=>{
  const {estimatePassword}=await import('./password.js');
  if(context.signal.aborted)throw new DOMException('Password estimate canceled','AbortError');
  return estimatePassword(value,context.userInputs);
};
