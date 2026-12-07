export type PasswordStrengthScore=0|1|2|3|4;
export interface PasswordStrengthContext {signal:AbortSignal;userInputs:readonly string[]}
export type PasswordStrengthEstimator=(value:string,context:PasswordStrengthContext)=>PasswordStrengthScore|Promise<PasswordStrengthScore>;
export interface PasswordStrengthState {readonly status:'idle'|'pending'|'ready'|'error';readonly score:PasswordStrengthScore|null}
export interface StrengthRequest {id:number;value:string;userInputs:readonly string[]}
export type StrengthResponse={id:number;score:PasswordStrengthScore}|{id:number;error:true};
