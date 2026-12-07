import IMask from 'imask';
export interface TextMaskOptions {mask?:string|undefined;unmask?:boolean|undefined}
/** Pure formatting, including SSR and form serialization, without a DOM mask instance. */
export function textMaskValue(value:string,options:TextMaskOptions={}) {
  if(!options.mask)return {value,display:value,complete:true,empty:value===''};
  const pattern=IMask.createMask({mask:options.mask});
  if(options.unmask)pattern.unmaskedValue=value;else pattern.value=value;
  return {value:options.unmask?pattern.unmaskedValue:pattern.value,display:pattern.value,complete:pattern.isComplete,empty:pattern.unmaskedValue===''};
}
export function fieldCounter(count:number,limit:number) {
  const ratio=limit===0?1:Math.min(1,Math.max(0,count/limit));
  return {ratio,state:count>=limit?'limit' as const:ratio>=.85?'near' as const:undefined};
}
