import { listenFormReset, type Cleanup } from '@palmui/core';
import { mountOtpSlots } from './otp-dom.js';
import { createResetGuard } from './dom-lifecycle.js';
import { otpLength, normalizeOtp, type OtpInputType } from './otp.js';
import type { FieldAppearance, TextFieldSize } from './text-input.js';

export type OtpStatus='idle'|'success'|'error';
export interface OtpFieldOptions {
  id?:string|undefined; name?:string|undefined; form?:string|undefined; label?:string|undefined; hint?:string|undefined; error?:string|undefined;
  value?:string|undefined; length?:number|undefined; type?:OtpInputType|undefined; mask?:boolean|undefined; status?:OtpStatus|undefined;
  appearance?:FieldAppearance|undefined; size?:TextFieldSize|undefined; required?:boolean|undefined; disabled?:boolean|undefined; readonly?:boolean|undefined;
  autofocus?:boolean|undefined; slotLabel?:string|undefined; successLabel?:string|undefined; errorLabel?:string|undefined;
  onChange?:((value:string)=>void)|undefined; onComplete?:((value:string)=>void)|undefined;
}
export interface OtpFieldBinding {
  readonly element:HTMLDivElement;readonly inputs:readonly HTMLInputElement[];readonly value:string;
  update(options:Partial<OtpFieldOptions>):void;focus(index?:number):void;destroy():void;
}
let sequence=0;
// Reserve every suffix the generated field can emit, not just the slots
// rendered now: a later resize or hint/error update must remain collision-free.
const generatedSuffixes=['label','hint','error',...Array.from({length:otpLength(Number.MAX_SAFE_INTEGER)},(_,index)=>String(index))];
function make<K extends keyof HTMLElementTagNameMap>(document:Document,tag:K,classes=''):HTMLElementTagNameMap[K]{const node=document.createElement(tag);node.className=classes;return node;}
function attr(node:Element,key:string,value:string|undefined){if(value===undefined)node.removeAttribute(key);else node.setAttribute(key,value);}

/** Full OTP presentation reuses the native slot binding, Unicode normalization and form semantics. */
export function mountOtpField(host:HTMLElement,initial:OtpFieldOptions={}):OtpFieldBinding {
  const document=host.ownerDocument;
  if(!host.isConnected)throw new Error('OtpField requires a connected host');
  const tree=host.getRootNode() as Document|ShadowRoot;
  let generated:string;do{generated='palm-otp-'+(++sequence);}while(generatedSuffixes.some(suffix=>tree.getElementById(generated+'-'+suffix)));
  let options={...initial},disposed=false,active=0,focused=false;
  const baseline=initial.value??'';
  const root=make(document,'div','palm-ui-otp-input'),label=make(document,'label','palm-ui-field__label'),labelText=document.createTextNode('');
  const star=make(document,'span','palm-ui-field__required');star.setAttribute('aria-hidden','true');star.textContent=' *';label.append(labelText);
  root.setAttribute('role','group');
  const row=make(document,'div','palm-ui-otp-input__row');row.dir='ltr';
  const caret=make(document,'span','palm-ui-otp-input__caret');caret.setAttribute('aria-hidden','true');
  const hidden=make(document,'input');hidden.type='hidden';
  const message=make(document,'span'),statusText=make(document,'span','palm-ui-otp-input__sr-only');statusText.setAttribute('role','status');statusText.setAttribute('aria-live','polite');
  root.append(label,row,hidden,statusText);host.append(root);
  let controller:ReturnType<typeof mountOtpSlots>|undefined,unsubscribe:Cleanup|undefined,stopReset:Cleanup|undefined;
  const resetGuard=createResetGuard(()=>controller?.reset(),()=>controller?.restore());
  type Slot={element:HTMLDivElement;input:HTMLInputElement;digit:HTMLSpanElement;ring:SVGSVGElement};
  let slots:Slot[]=[];
  const id=()=>options.id??generated;
  const length=()=>otpLength(options.length);
  const status=()=>options.error||options.status==='error'?'error':options.status??'idle';
  const current=()=>controller?.binding.getSnapshot().value??options.value??'';
  const inactive=()=>Boolean(options.disabled||options.readonly);
  function renderActive(){
    for(const [index,slot] of slots.entries()){
      slot.input.tabIndex=index===active?0:-1;slot.element.toggleAttribute('data-active',focused&&index===active);
    }
    caret.hidden=!focused||inactive();caret.style.display=caret.hidden?'none':'';
    const ratio=(active+.5)/length();
    caret.style.left='calc('+ratio*100+'% + '+(ratio-.5)+' * var(--palm-otp-gap))';
    caret.classList.toggle('palm-ui-otp-input__caret--filled',Boolean(controller?.binding.getSnapshot().slots[active]));
  }
  function renderDigits(){
    const snapshot=controller?.binding.getSnapshot();if(!snapshot)return;
    for(const [index,slot] of slots.entries()){
      const value=snapshot.slots[index]??'';
      if(value){slot.digit.textContent=options.mask?'•':value;if(slot.digit.parentNode!==slot.element)slot.element.append(slot.digit);}
      else slot.digit.remove();
    }
    renderActive();
  }
  function presentation(){
    const state=status(),name=options.label??'Код подтверждения';
    root.className='palm-ui-otp-input palm-ui-field-appearance--'+(options.appearance??'filled')+' palm-ui-otp-input--'+(options.size??'md');
    root.dataset.status=state;root.toggleAttribute('data-disabled',Boolean(options.disabled));root.toggleAttribute('data-readonly',Boolean(options.readonly));
    labelText.data=options.label??'';label.id=id()+'-label';label.htmlFor=id()+'-0';
    if(options.label){if(label.parentNode!==root)root.prepend(label);attr(root,'aria-labelledby',label.id);root.removeAttribute('aria-label');}
    else{label.remove();root.removeAttribute('aria-labelledby');root.setAttribute('aria-label',name);}
    if(options.required){if(star.parentNode!==label)label.append(star);}else star.remove();
    const description=options.error?id()+'-error':options.hint?id()+'-hint':undefined;
    if(description){message.id=description;message.className=options.error?'palm-ui-field__error':'palm-ui-field__hint';message.textContent=options.error||options.hint||'';attr(message,'aria-live',options.error?'polite':undefined);if(message.parentNode!==root)root.insertBefore(message,statusText);}else message.remove();
    statusText.textContent=state==='success'?options.successLabel??'Код принят.':state==='error'&&!options.error?options.errorLabel??'Проверьте код подтверждения.':'';
    hidden.name=options.name??'';attr(hidden,'form',options.form);hidden.disabled=Boolean(options.disabled);
    for(const [index,slot] of slots.entries()){
      const input=slot.input;input.id=id()+'-'+index;input.type=options.mask?'password':'text';input.inputMode=options.type==='letters'||options.type==='both'?'text':'numeric';input.disabled=Boolean(options.disabled);input.readOnly=Boolean(options.readonly);
      input.required=index===0&&Boolean(options.required);attr(input,'form',options.form);
      input.setAttribute('aria-label',name+': '+(options.slotLabel??'Символ {index} из {length}').replaceAll('{index}',String(index+1)).replaceAll('{length}',String(length())));
      attr(input,'aria-required',options.required?'true':undefined);attr(input,'aria-invalid',state==='error'?'true':undefined);attr(input,'aria-describedby',description);
      if(state!=='idle'){if(slot.ring.parentNode!==slot.element)slot.element.append(slot.ring);}else slot.ring.remove();
    }
    controller?.binding.refresh();renderDigits();
  }
  function build(value:string){
    unsubscribe?.();unsubscribe=undefined;controller?.binding.destroy();controller=undefined;row.replaceChildren();slots=[];focused=false;
    active=Math.max(0,Math.min(active,length()-1));row.style.setProperty('--palm-otp-length',String(length()));
    for(let index=0;index<length();index++){
      const element=make(document,'div','palm-ui-otp-input__slot'),input=make(document,'input','palm-ui-otp-input__native'),digit=make(document,'span','palm-ui-otp-input__digit');
      input.dataset.index=String(index);input.autocomplete=index===0?'one-time-code':'off';input.autocapitalize='off';input.spellcheck=false;digit.setAttribute('aria-hidden','true');
      element.style.setProperty('--palm-otp-index',String(index));element.append(input);
      const ns='http://www.w3.org/2000/svg',ring=document.createElementNS(ns,'svg'),rect=document.createElementNS(ns,'rect');ring.classList.add('palm-ui-otp-input__ring');ring.setAttribute('aria-hidden','true');rect.setAttribute('pathLength','1');ring.append(rect);
      slots.push({element,input,digit,ring});row.append(element);
    }
    row.append(caret);presentation();
    controller=mountOtpSlots({inputs:slots.map(slot=>slot.input),hidden,value,resetValue:baseline,type:options.type,
      onChange(value){options.value=value;options.onChange?.(value);},onComplete(value){options.onComplete?.(value);}},resetGuard.invalidate);
    unsubscribe=controller.binding.subscribe(renderDigits);renderDigits();
  }
  function activate(event:Event){
    const index=slots.findIndex(slot=>slot.input===event.target);if(index<0)return;active=index;focused=true;renderActive();
    if(event.type==='focusin')(event.target as HTMLInputElement).select();
  }
  function blur(event:FocusEvent){if(slots.some(slot=>slot.input===event.relatedTarget))return;focused=false;renderActive();}
  row.addEventListener('focusin',activate);row.addEventListener('click',activate);row.addEventListener('focusout',blur);
  function destroy(){if(disposed)return;disposed=true;row.removeEventListener('focusin',activate);row.removeEventListener('click',activate);row.removeEventListener('focusout',blur);try{stopReset?.();unsubscribe?.();controller?.binding.destroy();}finally{controller=undefined;slots=[];root.remove();}}
  try{build(baseline);stopReset=listenFormReset(hidden,resetGuard);if(options.autofocus&&!options.disabled)controller?.binding.focus(0);}catch(cause){destroy();throw cause;}
  return {element:root,get inputs(){return slots.map(slot=>slot.input);},get value(){return current();},focus(index){if(!disposed)controller?.binding.focus(index);},
    update(patch){
      if(disposed)return;
      const previous=options,next={...options,...patch},value='value'in patch?patch.value??'':current(),restore=slots.some(slot=>slot.input.matches(':focus'));
      const structural=otpLength(previous.length)!==otpLength(next.length)||previous.type!==next.type||previous.form!==next.form;
      options=next;
      if(structural){
        // A structural rebuild does not itself supersede the captured reset.
        // An explicit value, even an identical value, does.
        if('value'in patch)resetGuard.invalidate();
        build(normalizeOtp(value,length(),options.type).join(''));
        const target=slots[active]?.input;
        if(restore&&target&&document.activeElement===document.body&&!target.matches(':disabled'))controller?.binding.focus(active);
      }
      else{presentation();if('value'in patch)controller?.binding.setValue(value);renderDigits();}
    },destroy};
}
