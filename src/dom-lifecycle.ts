import type { CleanupScope, FormResetHandler } from '@palmui/core';

const owners = new WeakSet<HTMLElement>();
/** Claim all elements atomically and release them after other cleanup has run. */
export function claim(scope:CleanupScope,elements:readonly HTMLElement[]):void {
  const unique=new Set(elements);
  if(unique.size!==elements.length)throw new TypeError('Form binding elements must be distinct');
  for(const element of unique)if(owners.has(element)||!element.isConnected)throw new Error('Form binding requires connected, unbound elements');
  for(const element of unique)owners.add(element);
  scope.add(()=>{for(const element of unique)owners.delete(element);});
}
export function on<K extends keyof HTMLElementEventMap>(scope:CleanupScope,element:HTMLElement,type:K,handler:(event:HTMLElementEventMap[K])=>void):void{
  element.addEventListener(type,handler);
  scope.add(()=>element.removeEventListener(type,handler));
}
export function preserveAttributes(scope:CleanupScope,element:HTMLElement,names:readonly string[]):void {
  const saved=names.map(name=>[name,element.getAttribute(name)] as const);
  scope.add(()=>{for(const [name,value] of saved){if(value===null)element.removeAttribute(name);else element.setAttribute(name,value);}});
}
export function preserveValidity(scope:CleanupScope,input:HTMLInputElement):void{
  const previous=input.validity.customError?input.validationMessage:'';
  scope.add(()=>input.setCustomValidity(previous));
}
export function assertTextInput(input:HTMLInputElement,types:readonly string[]):void{
  if(!types.includes(input.type))throw new TypeError('Unsupported native input type: '+input.type);
}
export function assertHiddenValue(input:HTMLInputElement,hidden:HTMLInputElement):void{
  if(hidden.type!=='hidden'||hidden.ownerDocument!==input.ownerDocument||hidden.form!==input.form)throw new TypeError('Canonical value input must be hidden and share the form owner');
  if(input.name)throw new TypeError('Visible editor must not have a name when a canonical hidden field is used');
}
export function blocked(input:HTMLInputElement):boolean{return input.matches(':disabled')||input.readOnly;}
/** Avoid treating composition fragments as complete edits. Programmatic updates can invalidate a pending composition. */
export function bindTextEditing(scope:CleanupScope,input:HTMLInputElement,edit:()=>void,restore:()=>void,onCompositionStart?:()=>void) {
  let composing=false;
  on(scope,input,'compositionstart',()=>{composing=!blocked(input);if(composing)onCompositionStart?.();});
  on(scope,input,'compositionend',()=>{
    if(!composing){restore();return;}
    composing=false;if(blocked(input))restore();else edit();
  });
  on(scope,input,'input',event=>{
    if(blocked(input)){composing=false;restore();return;}
    if(!composing&&!(event as InputEvent).isComposing)edit();
  });
  return {get composing(){return composing;},cancel(){composing=false;}};
}

/** A later model write or edit supersedes an earlier native reset event. */
export function createResetGuard(reset:()=>void,restore:()=>void):FormResetHandler & {invalidate():void} {
  let revision=0;
  return {
    invalidate(){revision++;},
    capture(){const ticket=revision;return ()=>{if(ticket===revision)reset();else restore();};},
  };
}
