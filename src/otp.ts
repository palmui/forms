export type OtpInputType = 'numbers' | 'letters' | 'both';
export function otpLength(length?:number):number {return Math.max(1,Math.min(32,Math.trunc(Number.isFinite(length)?length!:6)));}
export function otpCharacters(value:string,type:OtpInputType='numbers'):string[] {
  const pattern=type==='letters'?/^[a-z]$/i:type==='both'?/^[a-z0-9]$/i:/^[0-9]$/;
  return [...value.normalize('NFKC')].map(char=>{
    const code=char.charCodeAt(0);
    return code>=0x660&&code<=0x669?String(code-0x660):code>=0x6f0&&code<=0x6f9?String(code-0x6f0):char;
  }).filter(char=>pattern.test(char));
}
export function normalizeOtp(value:string,length?:number,type?:OtpInputType):string[] {
  const size=otpLength(length),chars=otpCharacters(value,type).slice(0,size);
  return Array.from({length:size},(_,i)=>chars[i]??'');
}
export interface OtpEdit {readonly slots:string[];readonly focusIndex:number;readonly atEnd:boolean}
export function editOtp(slots:readonly string[],raw:string,index:number,type:OtpInputType='numbers'):OtpEdit|null {
  const length=slots.length;
  if(!length||!Number.isInteger(index)||index<0||index>=length)return null;
  const chars=otpCharacters(raw,type);
  if(!chars.length&&raw)return null;
  const start=chars.length>=length?0:index,next=[...slots];
  if(!chars.length)next[index]='';
  else chars.slice(0,length-start).forEach((char,offset)=>{next[start+offset]=char;});
  return {slots:next,focusIndex:Math.min(length-1,start+chars.length),atEnd:next.every(Boolean)&&start+chars.length>=length};
}

/** Coordinate IME events without a browser-specific delay. Gecko may deliver
 * a non-composing input after compositionend, while other engines deliver it
 * before compositionend. The composition must commit exactly once. */
export function createOtpComposition() {
  const active=new Set<number>(), trailing=new Set<number>();
  return {
    has(index:number):boolean{return active.has(index);},
    begin(index:number):void{trailing.delete(index);active.add(index);},
    end(index:number):boolean{trailing.add(index);return active.delete(index);},
    input(index:number,event:Pick<InputEvent,'isComposing'|'inputType'>):'ignore'|'restore'|'edit'{
      if(active.has(index)||event.isComposing)return 'ignore';
      const tail=trailing.delete(index);
      return tail&&(event.inputType==='insertCompositionText'||event.inputType==='insertFromComposition')?'restore':'edit';
    },
    cancel():void{for(const index of active)trailing.add(index);active.clear();},
  };
}
