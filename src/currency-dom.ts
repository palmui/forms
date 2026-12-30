import {createCleanupScope,createStore,listenFormReset,type ReadableStore} from '@palmui/core';
import {createCurrencyFormat,currencyCaret,finiteAmount,formatCurrencyNumber,normalizeCurrencyNumber,parseCurrency} from './currency.js';
import {stepNumber} from './number.js';
import {bindPressRepeat} from './press-repeat.js';
import type {CurrencyFormatOptions} from './types.js';
import {assertTextInput,assertHiddenValue,claim,on,preserveAttributes,preserveValidity,blocked,bindTextEditing,createResetGuard} from './dom-lifecycle.js';

export interface CurrencyBindingOptions extends CurrencyFormatOptions {
  input: HTMLInputElement;
  hidden: HTMLInputElement;
  value?: number|null|undefined;
  min?: number|undefined;
  max?: number|undefined;
  step?: number|undefined;
  largeStep?: number|undefined;
  allowNegative?: boolean|undefined;
  /** Expose spinbutton semantics and handle step keys. Defaults to true. */
  keyboardStepping?: boolean|undefined;
  /** Enable pointer holding; legacy bindings remain single-step by default. */
  holdToRepeat?: boolean|undefined;
  increment?: HTMLButtonElement|undefined;
  decrement?: HTMLButtonElement|undefined;
  onChange?: ((value:number|null)=>void)|undefined;
}
export interface CurrencyState {readonly value:number|null;readonly draft:string;readonly valid:boolean;readonly error:string}
export interface CurrencyBinding extends ReadableStore<CurrencyState>{setValue(value:number|null):void;step(direction:-1|1,large?:boolean):boolean;focus():void;destroy():void;}
export function mountCurrencyInput(options:CurrencyBindingOptions):CurrencyBinding{
  const {input,hidden,increment,decrement}=options,scope=createCleanupScope(),format=createCurrencyFormat(options);
  const keyboardStepping=options.keyboardStepping!==false;
  assertTextInput(input,['text','search']);assertHiddenValue(input,hidden);
  const buttons=[increment,decrement].filter((button):button is HTMLButtonElement=>!!button);
  if(buttons.some(button=>button.ownerDocument!==input.ownerDocument||button.type!=='button'))throw new TypeError('Currency step buttons must be type=button in the same document');
  const baseline=normalizeCurrencyNumber(options.value===undefined?parseCurrency(hidden.value||input.value,format)?.value:options.value,format);
  const min=finiteAmount(options.min),max=finiteAmount(options.max),unit=10**-format.precision;
  const low=options.allowNegative===false?Math.max(0,min??0):min;
  let lower=low===null?undefined:normalizeCurrencyNumber(low,format)??undefined;
  let upper=max===null?undefined:normalizeCurrencyNumber(max,format)??undefined;
  if(lower!==undefined&&low!==null&&lower<low)lower=stepNumber(lower,unit,1);
  if(upper!==undefined&&max!==null&&upper>max)upper=stepNumber(upper,unit,-1);
  const invalidBounds=lower!==undefined&&upper!==undefined&&lower>upper;
  const amount=normalizeCurrencyNumber(finiteAmount(options.step)!>0?options.step:1,format)||unit;
  let disposed=false,focused=input.matches(':focus'),editing:ReturnType<typeof bindTextEditing>|undefined;
  let before={start:0,end:0};
  function state(value:number|null,draft:string):CurrencyState{
    const parsed=parseCurrency(draft,format,options.allowNegative!==false);
    const error=blocked(input)?'':invalidBounds?'Недопустимый диапазон.':!parsed||parsed.value===undefined?'Введите корректную сумму.':parsed.value===null?input.required?'Введите сумму.':'':min!==null&&parsed.value<min?'Минимальная сумма: '+min:max!==null&&parsed.value>max?'Максимальная сумма: '+max:'';
    return Object.freeze({value,draft,valid:!error,error});
  }
  const store=createStore<CurrencyState>(state(baseline,formatCurrencyNumber(baseline,format,focused)));
  function nextValue(direction:-1|1,large=false):number|null{
    if(invalidBounds)return null;
    const largeAmount=finiteAmount(options.largeStep);
    const custom=large&&largeAmount!==null&&largeAmount>0;
    const step=custom?normalizeCurrencyNumber(largeAmount,format)||amount:amount;
    const next=normalizeCurrencyNumber(stepNumber(store.getSnapshot().value??0,step,direction,lower,upper,false,large&&!custom?10:1),format);
    if(next===null||parseCurrency(formatCurrencyNumber(next,format,true),format,options.allowNegative!==false)?.value!==next)return null;
    return next;
  }
  function sync(){
    if(disposed)return;
    const current=store.getSnapshot();
    if(!editing?.composing&&input.value!==current.draft)input.value=current.draft;
    hidden.value=current.value===null?'':format.canonical.format(current.value);hidden.disabled=input.matches(':disabled');
    input.setCustomValidity(current.error);
    if(keyboardStepping){
      if(current.value===null)input.removeAttribute('aria-valuenow');else input.setAttribute('aria-valuenow',String(current.value));
    }
    if(increment){const next=nextValue(1);increment.disabled=blocked(input)||next===null||next===current.value;}
    if(decrement){const next=nextValue(-1);decrement.disabled=blocked(input)||next===null||next===current.value;}
  }
  function publish(value:number|null,draft:string,notify:boolean){
    if(disposed)return;
    const previous=store.getSnapshot(),next=state(value,draft);
    if(previous.value!==next.value||previous.draft!==next.draft||previous.error!==next.error)store.setSnapshot(next);
    sync();if(notify&&previous.value!==next.value&&!disposed&&store.getSnapshot()===next)options.onChange?.(next.value);
  }
  function display(value:number|null,notify=false){publish(value,formatCurrencyNumber(value,format,focused),notify);}
  function setValue(value:number|null){if(disposed)return;resetGuard.invalidate();editing?.cancel();display(normalizeCurrencyNumber(value,format));}
  function edit(){
    if(blocked(input)||invalidBounds){sync();return;}
    const raw=input.value,start=input.selectionStart??raw.length,end=input.selectionEnd??start;
    const parsed=parseCurrency(raw,format,options.allowNegative!==false);
    if(!parsed){sync();input.setSelectionRange(Math.min(before.start,input.value.length),Math.min(before.end,input.value.length));return;}
    resetGuard.invalidate();const text=focused||parsed.value===undefined?parsed.text:formatCurrencyNumber(parsed.value,format);
    publish(parsed.value===undefined?store.getSnapshot().value:parsed.value,text,parsed.value!==undefined);
    if(!disposed&&input.matches(':focus'))input.setSelectionRange(currencyCaret(raw,text,start,format),currencyCaret(raw,text,end,format));
  }
  function move(direction:-1|1,large=false):boolean{
    if(disposed||blocked(input)||editing?.composing)return false;
    const next=nextValue(direction,large);if(next===null||next===store.getSnapshot().value)return false;
    resetGuard.invalidate();display(next,true);return true;
  }
  const resetGuard=createResetGuard(()=>{editing?.cancel();display(baseline,true);},sync);
  try{
    claim(scope,[input,hidden,...buttons]);scope.add(store.destroy);preserveValidity(scope,input);
    preserveAttributes(scope,input,['inputmode']);preserveAttributes(scope,hidden,['disabled']);
    input.inputMode='decimal';
    if(keyboardStepping){
      preserveAttributes(scope,input,['role','aria-valuemin','aria-valuemax','aria-valuenow']);
      input.setAttribute('role','spinbutton');
      if(!invalidBounds&&lower!==undefined)input.setAttribute('aria-valuemin',String(lower));else input.removeAttribute('aria-valuemin');
      if(!invalidBounds&&upper!==undefined)input.setAttribute('aria-valuemax',String(upper));else input.removeAttribute('aria-valuemax');
    }
    for(const button of buttons)preserveAttributes(scope,button,['disabled']);
    editing=bindTextEditing(scope,input,edit,sync,resetGuard.invalidate);
    on(scope,input,'beforeinput',()=>{before={start:input.selectionStart??0,end:input.selectionEnd??0};});
    on(scope,input,'focus',()=>{
      focused=true;
      const current=store.getSnapshot();
      // Let the browser finish focus/selection first. A synchronous value
      // rewrite can collapse select-all (including autofill and paste).
      queueMicrotask(()=>{
        if(disposed||!focused||!input.matches(':focus')||editing?.composing||store.getSnapshot()!==current||input.value!==current.draft)return;
        if(parseCurrency(current.draft,format,options.allowNegative!==false)?.value===undefined)return;
        const start=input.selectionStart??current.draft.length,end=input.selectionEnd??start,direction=input.selectionDirection??'none';
        display(current.value);
        if(!disposed&&input.matches(':focus'))input.setSelectionRange(currencyCaret(current.draft,input.value,start,format),currencyCaret(current.draft,input.value,end,format),direction);
      });
    });
    on(scope,input,'blur',()=>{focused=false;const wasComposing=editing?.composing;editing?.cancel();const current=store.getSnapshot();if(wasComposing||blocked(input)||parseCurrency(current.draft,format,options.allowNegative!==false)?.value!==undefined)display(current.value);else sync();});
    if(keyboardStepping)on(scope,input,'keydown',event=>{
      if(event.defaultPrevented||event.isComposing||editing?.composing||blocked(input)||event.ctrlKey||event.metaKey||event.altKey||invalidBounds)return;
      if(['ArrowUp','ArrowDown','PageUp','PageDown'].includes(event.key)){event.preventDefault();move(event.key==='ArrowUp'||event.key==='PageUp'?1:-1,event.shiftKey||event.key.startsWith('Page'));}
    });
    for(const [button,direction] of [[increment,1],[decrement,-1]] as const){
      if(!button)continue;
      if(options.holdToRepeat){
        const repeat=bindPressRepeat(button,{disabled:()=>disposed||blocked(input)||Boolean(editing?.composing)||invalidBounds,repeat:()=>true,step:()=>{move(direction);}});
        scope.add(repeat.destroy);
      }else{
        on(scope,button,'pointerdown',event=>{if(input.matches(':focus'))event.preventDefault();});
        on(scope,button,'click',event=>{if(!event.defaultPrevented)move(direction);});
      }
    }
    scope.add(listenFormReset(input,resetGuard));
    sync();
  }catch(error){scope.dispose();throw error;}
  return {getSnapshot:store.getSnapshot,subscribe:store.subscribe,setValue,step:move,focus(){if(!disposed)input.focus();},destroy(){if(disposed)return;disposed=true;editing?.cancel();scope.dispose();}};
}
