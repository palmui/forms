import {createCleanupScope,createStore,listenFormReset,type ReadableStore} from '@palmui/core';
import {otpCharacters,normalizeOtp,editOtp,createOtpComposition,type OtpInputType} from './otp.js';
import {assertTextInput,assertHiddenValue,claim,on,preserveAttributes,preserveValidity,blocked,createResetGuard} from './dom-lifecycle.js';

export interface OtpState {readonly value:string;readonly slots:readonly string[];readonly complete:boolean;readonly valid:boolean}
export interface OtpBindingOptions {
  inputs:readonly HTMLInputElement[];
  hidden:HTMLInputElement;
  value?:string|undefined;
  /** Optional form reset baseline, distinct from the initial displayed value. */
  resetValue?:string|undefined;
  type?:OtpInputType|undefined;
  required?:boolean|undefined;
  onChange?:(value:string)=>void;
  onComplete?:(value:string)=>void;
}
export interface OtpBinding extends ReadableStore<OtpState>{
  setValue(value:string):void;
  focus(index?:number):void;
  refresh():void;
  destroy():void;
}
/** Bind the caller's slot inputs and canonical hidden input. No markup is replaced. */
export function mountOtpInput(options:OtpBindingOptions):OtpBinding {
  return mountOtpSlots(options).binding;
}

/** Internal controller: a composed field can own the reset subscription at
 * the stable field boundary rather than at a disposable set of slots. */
export function mountOtpSlots(options:OtpBindingOptions,invalidateReset?:()=>void): {binding:OtpBinding;reset():void;restore():void} {
  const inputs=[...options.inputs],length=inputs.length,first=inputs[0];
  if(!first||length>32)throw new RangeError('OTP requires 1–32 input slots');
  const hidden=options.hidden,type=options.type??'numbers';
  for(const input of inputs){assertTextInput(input,['text','tel','password','search']);assertHiddenValue(input,hidden);}
  const scope=createCleanupScope(),baseline=options.value??(hidden.value||inputs.map(input=>input.value).join(''));
  let disposed=false,atEnd=false,activeIndex=-1;
  const composing=createOtpComposition();
  const unavailable=()=>inputs.some(blocked);
  function state(slots:readonly string[]):OtpState{
    const value=slots.join(''),complete=slots.every(Boolean);
    return Object.freeze({value,slots:Object.freeze([...slots]),complete,valid:unavailable()||complete||(!value&&!(options.required??first!.required))});
  }
  const store=createStore<OtpState>(state(normalizeOtp(baseline,length,type)));
  function sync(){
    if(disposed)return;
    const next=store.getSnapshot();
    inputs.forEach((input,i)=>{if(!composing.has(i)&&input.value!==next.slots[i])input.value=next.slots[i]??'';});
    hidden.value=next.value;hidden.disabled=inputs.some(input=>input.matches(':disabled'));
    first!.setCustomValidity(next.valid?'':'Введите код из '+length+' символов.');
  }
  function publish(slots:readonly string[],notify:boolean,complete:boolean){
    if(disposed)return;
    const previous=store.getSnapshot(),next=state(slots);
    const changed=next.slots.some((char,i)=>char!==previous.slots[i]);
    if(changed||next.valid!==previous.valid)store.setSnapshot(next);
    sync();
    if(notify&&previous.value!==next.value&&!disposed&&store.getSnapshot()===next){
      options.onChange?.(next.value);
      if(complete&&next.complete&&store.getSnapshot().value===next.value&&!disposed)options.onComplete?.(next.value);
    }
  }
  function focus(index=store.getSnapshot().slots.findIndex(char=>!char)){
    if(disposed)return;
    atEnd=false;activeIndex=Math.max(0,Math.min(length-1,index<0?length-1:index));
    const input=inputs[activeIndex];input?.focus();input?.select();
  }
  function edit(raw:string,index:number){
    if(disposed||unavailable()){sync();return;}
    const result=editOtp(store.getSnapshot().slots,raw,index,type);
    if(!result){sync();return;}
    invalidate();publish(result.slots,true,true);
    // Consumer callbacks may replace the code, disable the field or dispose
    // the binding. Do not apply a stale edit's focus/terminal state afterwards.
    if(!disposed&&!unavailable()&&result.slots.every((char,i)=>store.getSnapshot().slots[i]===char)){
      focus(result.focusIndex);atEnd=result.atEnd;
    }
  }
  function key(event:KeyboardEvent,index:number){
    if(event.defaultPrevented||event.isComposing||composing.has(index)||event.ctrlKey||event.metaKey||event.altKey)return;
    const target=event.key==='ArrowLeft'?index-1:event.key==='ArrowRight'?index+1:event.key==='Home'?0:event.key==='End'?length-1:undefined;
    if(target!==undefined){event.preventDefault();focus(target);return;}
    if(unavailable())return;
    if(atEnd&&index===length-1&&event.key.length===1){event.preventDefault();return;}
    if(event.key==='Backspace'||event.key==='Delete'){
      event.preventDefault();const slots=[...store.getSnapshot().slots];
      if(event.key==='Backspace'&&!slots[index])focus(index-1);
      else{slots[index]='';invalidate();publish(slots,true,false);focus(index);}
    }else if(event.key.length===1&&!otpCharacters(event.key,type).length)event.preventDefault();
  }
  function reset(){composing.cancel();atEnd=false;publish(normalizeOtp(options.resetValue??baseline,length,type),true,false);}
  const resetGuard=createResetGuard(reset,sync);
  const invalidate=invalidateReset??resetGuard.invalidate;
  try{
    claim(scope,[...inputs,hidden]);scope.add(store.destroy);preserveAttributes(scope,hidden,['disabled']);preserveValidity(scope,first);
    inputs.forEach((input,index)=>{
      preserveAttributes(scope,input,['maxlength','inputmode']);
      input.removeAttribute('maxlength');if(!input.hasAttribute('inputmode'))input.inputMode=type==='numbers'?'numeric':'text';
      on(scope,input,'focus',()=>{if(activeIndex!==index){activeIndex=index;atEnd=false;}});
      on(scope,input,'click',()=>{activeIndex=index;atEnd=false;input.select();});
      on(scope,input,'input',event=>{
        const action=composing.input(index,event as InputEvent);
        if(action==='edit')edit(input.value,index);
        else if(action==='restore')sync();
      });
      on(scope,input,'compositionstart',()=>{if(!unavailable()){invalidate();composing.begin(index);}});
      on(scope,input,'compositionend',()=>{if(composing.end(index))edit(input.value,index);else sync();});
      on(scope,input,'paste',event=>{
        if(event.defaultPrevented||!event.clipboardData)return;
        event.preventDefault();
        const text=event.clipboardData.getData('text/plain');
        if(text)edit(text,index);
      });
      on(scope,input,'keydown',event=>key(event,index));
    });
    if(!invalidateReset)scope.add(listenFormReset(first,resetGuard));
    sync();
  }catch(error){scope.dispose();throw error;}
  const binding:OtpBinding={getSnapshot:store.getSnapshot,subscribe:store.subscribe,focus,refresh(){if(disposed)return;if(unavailable())composing.cancel();publish(store.getSnapshot().slots,false,false);},setValue(value){if(disposed)return;invalidate();composing.cancel();atEnd=false;publish(normalizeOtp(value,length,type),false,false);},destroy(){if(disposed)return;disposed=true;composing.cancel();scope.dispose();}};
  return {binding,reset,restore:sync};
}
