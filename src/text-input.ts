import IMask, { type InputMask } from 'imask';
import { createCleanupScope, listenFormReset } from '@palmui/core';
import { limitText,textLimit } from './length.js';
import { textMaskValue, type TextMaskOptions } from './input-model.js';
import { createResetGuard } from './dom-lifecycle.js';

export type TextInputType='text'|'email'|'password'|'search'|'url'|'tel';
export type FieldAppearance='subtle'|'filled'|'transparent'|'transparent-strong'|'borderless'|'borderless-raised';
export type TextFieldSize='sm'|'md'|'lg';
export interface TextInputOptions extends TextMaskOptions {
  value?:string|undefined;
  type?:TextInputType|undefined;
  id?:string|undefined;
  name?:string|undefined;
  form?:string|undefined;
  placeholder?:string|undefined;
  autocomplete?:string|undefined;
  size?:TextFieldSize|undefined;
  maxlength?:number|undefined;
  disabled?:boolean|undefined;
  readonly?:boolean|undefined;
  required?:boolean|undefined;
  invalid?:boolean|undefined;
  ariaLabel?:string|undefined;
  describedBy?:string|undefined;
  onChange?:((value:string)=>void)|undefined;
}
export interface TextInputBinding {
  readonly element:HTMLSpanElement;
  readonly input:HTMLInputElement;
  readonly value:string;
  readonly displayValue:string;
  readonly leading:HTMLSpanElement;
  readonly trailing:HTMLSpanElement;
  update(options:Partial<TextInputOptions>):void;
  setAdornments(leading?:Node|null,trailing?:Node|null):void;
  focus(options?:FocusOptions):void;
  destroy():void;
}
function make<K extends keyof HTMLElementTagNameMap>(document:Document,tag:K,classes=''):HTMLElementTagNameMap[K]{const element=document.createElement(tag);element.className=classes;return element;}
function attr(node:Element,key:string,value:string|undefined){if(value===undefined)node.removeAttribute(key);else node.setAttribute(key,value);}

/** Owns the editor, optional raw-value input and adornments, not application state. */
export function mountTextInput(host:HTMLElement,initial:TextInputOptions={}):TextInputBinding{
  const document=host.ownerDocument,view=document.defaultView;
  if(!host.isConnected||!view)throw new Error('TextInput requires a connected host');
  const scope=createCleanupScope();
  let options={...initial},value=initial.value??'',display='',mask:InputMask<{mask:string}>|undefined,pattern:string|undefined;
  let writing=false,composing=false,disposed=false;
  const baseline=value;
  const shell=make(document,'span','palm-ui-input-shell'),input=make(document,'input','palm-ui-input');
  const leading=make(document,'span','palm-ui-input-adornment palm-ui-input-adornment--leading'),trailing=make(document,'span','palm-ui-input-adornment palm-ui-input-adornment--trailing');
  const hidden=make(document,'input');hidden.type='hidden';
  shell.append(input);host.append(shell);
  scope.add(()=>{hidden.remove();shell.remove();});
  const blocked=()=>input.matches(':disabled')||input.readOnly;
  function validity(){
    input.setCustomValidity(!blocked()&&mask&&((options.required&&!mask.unmaskedValue)||(mask.unmaskedValue&&!mask.masked.isComplete))?'Заполните поле полностью.':'');
  }
  function measure(){
    for(const [name,node] of [['leading',leading],['trailing',trailing]] as const){
      const size=node.parentNode===shell?node.offsetWidth:0;
      if(size)shell.style.setProperty('--palm-input-'+name+'-width',size+'px');else shell.style.removeProperty('--palm-input-'+name+'-width');
    }
  }
  const observer=view.ResizeObserver?new view.ResizeObserver(measure):undefined;
  observer?.observe(leading);observer?.observe(trailing);scope.add(()=>observer?.disconnect());
  function adornments(start?:Node|null,end?:Node|null){
    if(disposed)return;
    if(start){if(leading.firstChild!==start||leading.childNodes.length!==1)leading.replaceChildren(start);if(leading.parentNode!==shell)shell.prepend(leading);}else{leading.remove();leading.replaceChildren();}
    if(end){if(trailing.firstChild!==end||trailing.childNodes.length!==1)trailing.replaceChildren(end);if(trailing.parentNode!==shell)shell.append(trailing);}else{trailing.remove();trailing.replaceChildren();}
    shell.toggleAttribute('data-adorned',Boolean(start||end));measure();
  }
  function form(){
    const raw=Boolean(options.mask&&options.unmask&&options.name);
    attr(input,'name',raw?undefined:options.name);
    if(raw){hidden.name=options.name!;hidden.value=value;hidden.disabled=Boolean(options.disabled);attr(hidden,'form',options.form);if(hidden.parentNode!==host)host.insertBefore(hidden,shell.nextSibling);}
    else hidden.remove();
  }
  function sync(){
    writing=true;
    try{
      if(mask){if(options.unmask)mask.unmaskedValue=value;else mask.value=value;display=mask.value;if(input.value!==display)input.value=display;}
      else {display=value;if(input.value!==display)input.value=display;}
      form();validity();
    }finally{writing=false;}
  }
  function publish(next:string){
    resetGuard.invalidate();const changed=next!==value;value=next;form();validity();
    if(changed&&!disposed)options.onChange?.(value);
  }
  function accept(){
    if(writing||disposed||!mask)return;
    if(blocked()){sync();return;}
    const accepted=limitText(mask.value,textLimit(options.maxlength),display);
    if(accepted!==mask.value){writing=true;try{mask.value=accepted;}finally{writing=false;}}
    display=mask.value;publish(options.unmask?mask.unmaskedValue:mask.value);
  }
  function releaseMask(){const previous=mask;mask=undefined;previous?.destroy();}
  scope.add(releaseMask);
  function configureMask(){
    const next=options.mask||undefined;
    if(pattern===next)return;
    releaseMask();pattern=next;
    input.type=next?'text':options.type??'text';
    if(next){
      const formatted=textMaskValue(value,options);
      input.value=formatted.display;
      mask=IMask(input,{mask:next});mask.on('accept',accept);
    }
  }
  function edit(event?:Event){
    if(disposed||writing||mask||composing||(event as InputEvent|undefined)?.isComposing)return;
    if(blocked()){sync();return;}
    const next=limitText(input.value,textLimit(options.maxlength),display);display=next;
    if(input.value!==next)input.value=next;
    publish(next);
  }
  function present(){
    input.type=options.mask?'text':options.type??'text';
    input.className='palm-ui-input'+(options.size?' palm-ui-field-size--'+options.size:'');
    attr(input,'id',options.id);attr(input,'placeholder',options.placeholder);attr(input,'form',options.form);attr(input,'autocomplete',options.autocomplete);
    attr(input,'aria-label',options.ariaLabel);attr(input,'aria-describedby',options.describedBy);attr(input,'aria-invalid',options.invalid?'true':undefined);
    attr(input,'maxlength',textLimit(options.maxlength)===undefined?undefined:String(textLimit(options.maxlength)));
    input.disabled=Boolean(options.disabled);input.readOnly=Boolean(options.readonly);input.required=Boolean(options.required);
    configureMask();
    // Presentation can change during an IME edit without replacing its draft.
    if(composing&&!mask){form();validity();}else sync();
  }
  function start(){composing=!blocked();if(composing)resetGuard.invalidate();}
  function end(){if(!composing){sync();return;}composing=false;edit();}
  function focusAdornment(event:PointerEvent){if(event.defaultPrevented||event.button!==0||input.matches(':disabled'))return;const target=event.target as Element|null;if(target?.closest?.('button,a[href],input,select,textarea,[tabindex],[contenteditable="true"]'))return;event.preventDefault();input.focus({preventScroll:true});}
  const listeners=[[input,'compositionstart',start],[input,'compositionend',end],[input,'input',edit],[leading,'pointerdown',focusAdornment],[trailing,'pointerdown',focusAdornment]] as const;
  const resetGuard=createResetGuard(()=>{
    if(disposed)return;composing=false;value=baseline;sync();options.onChange?.(value);
  },()=>{if(disposed)return;if(composing&&!mask){form();validity();}else sync();});
  try{
    for(const [node,event,callback] of listeners){node.addEventListener(event,callback as EventListener);scope.add(()=>node.removeEventListener(event,callback as EventListener));}
    scope.add(listenFormReset(input,resetGuard));
    present();
  }catch(cause){disposed=true;scope.dispose();throw cause;}
  return {element:shell,input,leading,trailing,get value(){return value;},get displayValue(){return display;},setAdornments:adornments,
    focus(focusOptions){if(!disposed)input.focus(focusOptions);},
    update(patch){
      if(disposed)return;
      const previous=options,next={...options,...patch};
      const modeChanged=previous.unmask!==next.unmask&&previous.mask===next.mask&&Boolean(next.mask);
      const nextValue='value'in patch?patch.value??'':modeChanged&&mask?(next.unmask?mask.unmaskedValue:mask.value):value;
      options=next;value=nextValue;
      if(options.disabled||options.readonly||'value'in patch||previous.mask!==options.mask||input.type!==(options.mask?'text':options.type??'text'))composing=false;
      present();
      if('value'in patch||modeChanged||previous.mask!==options.mask)resetGuard.invalidate();
    },
    destroy(){if(disposed)return;disposed=true;scope.dispose();}
  };
}
