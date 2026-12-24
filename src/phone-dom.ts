import {createCleanupScope,createStore,listenFormReset,type ReadableStore} from '@palmui/core';
import {parseDigits,parseIncompletePhoneNumber} from 'libphonenumber-js/min';
import {phoneCountry,phoneCountries,readPhone,maskPhone,phonePlaceholder} from './phone.js';
import type {PhoneCountry,PhoneInputState} from './types.js';
import {assertTextInput,assertHiddenValue,claim,on,preserveAttributes,preserveValidity,blocked,bindTextEditing,createResetGuard} from './dom-lifecycle.js';

export interface PhoneBindingOptions {
  input: HTMLInputElement;
  hidden: HTMLInputElement;
  country?: PhoneCountry | undefined;
  countrySelect?: HTMLSelectElement | undefined;
  countries?: readonly PhoneCountry[] | undefined;
  locale?: string | undefined;
  value?: string | undefined;
  international?: boolean | undefined;
  validate?: boolean | undefined;
  onChange?: ((state: Readonly<PhoneInputState>)=>void) | undefined;
}
export interface PhoneBinding extends ReadableStore<PhoneInputState> {
  setValue(value:string):void;
  setCountry(country:PhoneCountry):void;
  focus():void;
  destroy():void;
}
export function mountPhoneInput(options:PhoneBindingOptions):PhoneBinding{
  const {input,hidden,countrySelect}=options,doc=input.ownerDocument;
  assertTextInput(input,['tel','text']);assertHiddenValue(input,hidden);
  if(countrySelect&&(countrySelect.ownerDocument!==doc||countrySelect.form!==input.form||countrySelect.name))throw new TypeError('Country selector must be unnamed and share the form owner');
  const scope=createCleanupScope();
  const countries=phoneCountries(options.locale??'en',options.countries);
  if(!countries.length)throw new RangeError('No supported phone countries');
  const allowed=new Set(countries.map(country=>country.code));
  const initialCountry=phoneCountry(options.country??(countrySelect?.value as PhoneCountry||'ES'));
  let country=allowed.has(initialCountry)?initialCountry:countries[0]!.code;
  const international=options.international??!countrySelect;
  const initial=options.value??(hidden.value||input.value);
  const baselineCountry=country;
  const ownsPlaceholder=!input.hasAttribute('placeholder');
  let disposed=false,editing:ReturnType<typeof bindTextEditing>|undefined;
  const store=createStore<PhoneInputState>(Object.freeze(readPhone(initial,country,international)));
  function sync(){
    if(disposed)return;
    const state=store.getSnapshot();
    if(!editing?.composing&&input.value!==state.formatted)input.value=state.formatted;
    hidden.value=state.value;hidden.disabled=input.matches(':disabled');
    if(countrySelect){countrySelect.value=country;countrySelect.disabled=blocked(input);}
    if(ownsPlaceholder)input.placeholder=phonePlaceholder(country,international);
    const invalid=blocked(input)||options.validate===false?'':!state.value?input.required?'Введите номер телефона.':'':!allowed.has(state.country)?'Страна этого номера недоступна.':state.isPossible?'':'Введите полный номер телефона.';
    input.setCustomValidity(invalid);
  }
  function publish(next:PhoneInputState,notify:boolean){
    if(disposed)return;
    resetGuard.invalidate();const previous=store.getSnapshot();
    if(Object.keys(next).some(key=>next[key as keyof PhoneInputState]!==previous[key as keyof PhoneInputState]))store.setSnapshot(Object.freeze(next));
    sync();
    if(notify&&!disposed&&store.getSnapshot()===next&&(previous.value!==next.value||previous.country!==next.country))options.onChange?.(next);
  }
  function adopt(raw:string,mask=false,notify=false,caret?:number){
    if(disposed)return;
    const full=parseIncompletePhoneNumber(raw).startsWith('+');
    const before=readPhone(raw,country,international);
    const next=mask?maskPhone(raw,country,international):before;
    if(full&&allowed.has(next.country))country=next.country;
    publish(next,notify);
    if(caret!==undefined&&!disposed&&input.matches(':focus')){
      if(full&&caret===raw.length){input.setSelectionRange(input.value.length,input.value.length);return;}
      const removed=full?next.callingCode.length-1:Math.max(0,parseDigits(raw).length-before.nationalNumber.length);
      const count=Math.max(0,parseDigits(raw.slice(0,caret)).length-removed)+(international&&next.value?next.callingCode.length-1:0);
      let index=0,digits=0;
      while(index<input.value.length&&digits<count){if(/\d/.test(input.value[index]!))digits++;index++;}
      input.setSelectionRange(index,index);
    }
  }
  function setCountry(next:PhoneCountry,notify=false){
    if(disposed)return;
    if(!allowed.has(next))throw new RangeError('Unsupported phone country');
    resetGuard.invalidate();if(country===next){sync();return;}
    editing?.cancel();const national=store.getSnapshot().nationalNumber;country=next;
    adopt(national,true,notify);
  }
  function edit(){adopt(input.value,true,true,input.selectionStart??input.value.length);}
  const resetGuard=createResetGuard(()=>{editing?.cancel();country=baselineCountry;adopt(initial,false,true);},sync);
  try{
    claim(scope,[input,hidden,...(countrySelect?[countrySelect]:[])]);scope.add(store.destroy);
    preserveAttributes(scope,input,['placeholder','inputmode']);preserveAttributes(scope,hidden,['disabled']);preserveValidity(scope,input);
    if(!input.hasAttribute('inputmode'))input.inputMode='tel';
    if(countrySelect){
      const children=[...countrySelect.childNodes],value=countrySelect.value;
      preserveAttributes(scope,countrySelect,['disabled']);
      scope.add(()=>{countrySelect.replaceChildren(...children);countrySelect.value=value;});
      countrySelect.replaceChildren(...countries.map(country=>{const option=doc.createElement('option');option.value=country.code;option.textContent=country.name+' '+country.callingCode;return option;}));
      on(scope,countrySelect,'change',()=>{if(blocked(input)){sync();return;}setCountry(countrySelect.value as PhoneCountry,true);});
    }
    editing=bindTextEditing(scope,input,edit,sync,resetGuard.invalidate);
    on(scope,input,'beforeinput',event=>{
      const e=event as InputEvent;
      if(editing?.composing||e.isComposing||blocked(input)||!e.cancelable||input.selectionStart!==input.selectionEnd)return;
      const backward=e.inputType==='deleteContentBackward';
      if(!backward&&e.inputType!=='deleteContentForward')return;
      const caret=input.selectionStart??0;
      let index=backward?caret-1:caret;
      if(index<0||index>=input.value.length||/\d/.test(input.value[index]!))return;
      while(index>=0&&index<input.value.length&&!/\d/.test(input.value[index]!))index+=backward?-1:1;
      if(index<0||index>=input.value.length)return;
      e.preventDefault();const raw=input.value.slice(0,index)+input.value.slice(index+1);
      adopt(raw,true,true,backward?index:caret);
    });
    scope.add(listenFormReset(input,resetGuard));
    adopt(initial);
  }catch(error){scope.dispose();throw error;}
  return {getSnapshot:store.getSnapshot,subscribe:store.subscribe,setValue(value){if(disposed)return;editing?.cancel();adopt(value);},setCountry:next=>setCountry(next),focus(){if(!disposed)input.focus();},destroy(){if(disposed)return;disposed=true;editing?.cancel();scope.dispose();}};
}
