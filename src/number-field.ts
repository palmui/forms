import { createCleanupScope, listenFormReset } from '@palmui/core';
import { createNumberController, type NumberOptions, type NumberState } from './number-controller.js';
import { finiteNumber, parseNumber, stepNumber } from './number.js';
import { bindTextEditing, on, createResetGuard } from './dom-lifecycle.js';
import { bindPressRepeat } from './press-repeat.js';

export type NumberFieldStepperStyle='end'|'split'|'stacked'|'none';
export type NumberFieldWheel=boolean|'focus'|'hover';
export interface NativeNumberFieldOptions extends NumberOptions {
  id?:string|undefined;
  name?:string|undefined;
  form?:string|undefined;
  label?:string|undefined;
  hint?:string|undefined;
  error?:string|undefined;
  placeholder?:string|undefined;
  appearance?:'subtle'|'filled'|'transparent'|'transparent-strong'|'borderless'|'borderless-raised'|undefined;
  size?:'sm'|'md'|'lg'|undefined;
  steppers?:NumberFieldStepperStyle|undefined;
  stepperAppearance?:'auto'|'hover'|'none'|undefined;
  controls?:boolean|undefined;
  holdToRepeat?:boolean|undefined;
  largeStep?:number|undefined;
  wheel?:NumberFieldWheel|undefined;
  wheelLoop?:boolean|undefined;
  decrementLabel?:string|undefined;
  incrementLabel?:string|undefined;
}
export interface NumberFieldBinding {
  readonly element:HTMLDivElement;
  readonly input:HTMLInputElement;
  readonly value:number|null;
  update(options:Partial<NativeNumberFieldOptions>):void;
  stepUp():boolean;
  stepDown():boolean;
  focus():void;
  destroy():void;
}
let sequence=0;
const iconPaths={plus:['M12 5l0 14','M5 12l14 0'],minus:['M5 12l14 0'],up:['M6 15l6 -6l6 6'],down:['M6 9l6 6l6 -6']} as const;
function glyph(document:Document,name:keyof typeof iconPaths,size:number){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  for(const [key,value] of Object.entries({width:String(size),height:String(size),viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
  for(const d of iconPaths[name]){const path=document.createElementNS(ns,'path');path.setAttribute('d',d);svg.append(path);}
  return svg;
}
function make<K extends keyof HTMLElementTagNameMap>(document:Document,tag:K,cls=''):HTMLElementTagNameMap[K]{const element=document.createElement(tag);element.className=cls;return element;}
function set(element:Element,name:string,value:string|undefined){if(value===undefined)element.removeAttribute(name);else element.setAttribute(name,value);}

/** Full Palm field using the same numeric controller and exact decimal arithmetic as lower-level bindings. */
export function mountNumberField(host:HTMLElement,initial:NativeNumberFieldOptions={}):NumberFieldBinding{
  const document=host.ownerDocument,scope=createCleanupScope();
  let generated:string;do{generated='palm-number-'+(++sequence);}while(document.getElementById(generated));
  let options={...initial};
  const root=make(document,'div','palm-ui-field'),label=make(document,'label','palm-ui-field__label'),requiredMark=make(document,'span','palm-ui-field__required');
  requiredMark.setAttribute('aria-hidden','true');requiredMark.textContent=' *';
  const labelText=document.createTextNode('');label.append(labelText);
  const control=make(document,'div','palm-ui-number-field'),input=make(document,'input','palm-ui-input');
  input.type='text';input.inputMode='decimal';input.setAttribute('role','spinbutton');control.append(input);
  const steppers=make(document,'div','palm-ui-input-steppers');
  const decrement=make(document,'button','palm-ui-stepper-button'),increment=make(document,'button','palm-ui-stepper-button');
  decrement.type=increment.type='button';decrement.dataset.direction='decrement';increment.dataset.direction='increment';
  const footer=make(document,'div','palm-ui-field__footer'),message=make(document,'span');footer.append(message);
  root.append(label,control);host.append(root);
  scope.add(()=>root.remove());
  const min=()=>finiteNumber(options.min)??undefined,max=()=>finiteNumber(options.max)??undefined;
  const invalidRange=()=>min()!==undefined&&max()!==undefined&&min()!>max()!;
  const controller=createNumberController({...options,onChange:value=>options.onChange?.(value)});
  scope.add(()=>controller.destroy());
  let editing:ReturnType<typeof bindTextEditing>|undefined;
  const state=()=>controller.getSnapshot();
  const blocked=()=>scope.disposed||input.matches(':disabled')||input.readOnly||invalidRange()||Boolean(editing?.composing);
  function nextValue(direction:-1|1,loop=false,large=false){
    const value=parseNumber(state().draft)??state().value??0;
    const step=finiteNumber(options.step),custom=finiteNumber(options.largeStep);
    return stepNumber(value,large&&custom!==null&&custom>0?custom:step!==null&&step>0?step:1,direction,min(),max(),loop,large&&!(custom!==null&&custom>0)?10:1);
  }
  function move(direction:-1|1,loop=false,large=false){
    if(blocked())return false;
    const next=nextValue(direction,loop,large);
    if(next===parseNumber(state().draft))return false;
    resetGuard.invalidate();controller.edit(String(next));return true;
  }
  const dec=bindPressRepeat(decrement,{disabled:blocked,repeat:()=>options.holdToRepeat!==false,step:()=>{move(-1);}});
  const inc=bindPressRepeat(increment,{disabled:blocked,repeat:()=>options.holdToRepeat!==false,step:()=>{move(1);}});
  scope.add(dec.destroy);scope.add(inc.destroy);
  const media=document.defaultView?.matchMedia('(pointer: coarse)');
  let lastLayout: string|undefined;
  function arrange(){
    const variant=options.controls===false?'none':options.steppers??'end',vertical=variant==='stacked'&&!media?.matches;
    const key=variant+':'+vertical;
    control.dataset.steppers=variant;control.dataset.stepperAppearance=options.stepperAppearance??'auto';
    if(key===lastLayout)return;
    lastLayout=key;dec.stop();inc.stop();
    const focused=(control.getRootNode() as Document|ShadowRoot).activeElement,restore=control.contains(focused);
    decrement.className='palm-ui-stepper-button'+(variant==='split'?' palm-ui-stepper-button--split palm-ui-stepper-button--start':'');
    increment.className='palm-ui-stepper-button'+(variant==='split'?' palm-ui-stepper-button--split palm-ui-stepper-button--end':'');
    decrement.replaceChildren(glyph(document,vertical?'down':'minus',vertical?14:16));
    increment.replaceChildren(glyph(document,vertical?'up':'plus',vertical?14:16));
    steppers.toggleAttribute('data-vertical',vertical);
    if(variant==='none'){decrement.remove();increment.remove();steppers.remove();}
    else if(variant==='split'){control.insertBefore(decrement,input);control.append(increment);steppers.remove();}
    else{if(steppers.parentNode!==control)control.append(steppers);steppers.append(...(vertical?[increment,decrement]:[decrement,increment]));}
    return restore&&focused&&control.contains(focused)?focused as HTMLElement:undefined;
  }
  function validation(s:NumberState){
    if(input.matches(':disabled')||input.readOnly)return '';
    switch(s.error){case 'required':return 'Введите число.';case 'number':return 'Введите корректное число.';case 'min':return 'Минимальное значение: '+min()+'.';case 'max':return 'Максимальное значение: '+max()+'.';default:return '';}
  }
  function sync(){
    if(scope.disposed)return;
    const s=state();
    if(!editing?.composing&&input.value!==s.draft)input.value=s.draft;
    set(input,'aria-valuenow',s.value===null?undefined:String(s.value));
    input.setCustomValidity(validation(s));
    const off=blocked();
    decrement.disabled=off||nextValue(-1)===parseNumber(s.draft);
    increment.disabled=off||nextValue(1)===parseNumber(s.draft);
    if(decrement.disabled||options.holdToRepeat===false)dec.stop();
    if(increment.disabled||options.holdToRepeat===false)inc.stop();
  }
  function arrangeAndSync(){
    const focused=arrange();
    sync();
    // A moved stepper may lose focus inside a shadow root. Restore only
    // retained, enabled controls, and never override an intentional focus move.
    if(focused?.isConnected&&!focused.matches(':disabled')&&document.activeElement===document.body)focused.focus({preventScroll:true});
  }
  function present(){
    const id=options.id??generated;
    root.className='palm-ui-field palm-ui-field-appearance--'+(options.appearance??'filled')+' palm-ui-field--standard'+(options.size?' palm-ui-field-size--'+options.size:'');
    root.toggleAttribute('data-invalid',Boolean(options.error));if(options.error)root.dataset.invalid='true';
    input.id=id;input.name=options.name??'';set(input,'form',options.form);input.placeholder=options.placeholder??'';
    input.disabled=Boolean(options.disabled||invalidRange());input.readOnly=Boolean(options.readonly);input.required=Boolean(options.required);
    set(input,'aria-valuemin',min()===undefined?undefined:String(min()));set(input,'aria-valuemax',max()===undefined?undefined:String(max()));
    set(input,'aria-invalid',options.error?'true':undefined);
    label.htmlFor=id;labelText.data=options.label??'';
    if(options.required){if(requiredMark.parentNode!==label)label.append(requiredMark);}else requiredMark.remove();
    if(options.label===undefined){label.remove();set(input,'aria-label','Number');}else{if(label.parentNode!==root)root.prepend(label);set(input,'aria-label',undefined);}
    const description=options.error||options.hint;
    if(description){
      message.id=id+(options.error?'-error':'-hint');message.className=options.error?'palm-ui-field__error':'palm-ui-field__hint';message.textContent=description;
      set(message,'aria-live',options.error?'polite':undefined);set(input,'aria-describedby',message.id);if(footer.parentNode!==root)root.append(footer);
    }else{footer.remove();set(input,'aria-describedby',undefined);}
    decrement.setAttribute('aria-label',options.decrementLabel??'Уменьшить значение');increment.setAttribute('aria-label',options.incrementLabel??'Увеличить значение');
    arrangeAndSync();
  }
  function restore(){input.value=state().draft;sync();}
  function commit(){if(!blocked())controller.commit();sync();}
  const resetGuard=createResetGuard(()=>{editing?.cancel();controller.reset();sync();},sync);
  try{
    editing=bindTextEditing(scope,input,()=>{resetGuard.invalidate();controller.edit(input.value);sync();},restore,resetGuard.invalidate);
    scope.add(controller.subscribe(sync));
    scope.add(listenFormReset(input,resetGuard));
    on(scope,input,'compositionstart',()=>{sync();});
    on(scope,input,'compositionend',()=>{sync();});
    on(scope,input,'blur',()=>{if(editing?.composing){editing.cancel();resetGuard.invalidate();controller.edit(input.value);}commit();});
    on(scope,input,'change',commit);
    on(scope,input,'keydown',event=>{
      if(event.defaultPrevented||event.isComposing||blocked()||event.ctrlKey||event.metaKey||event.altKey)return;
      if(['ArrowUp','ArrowDown','PageUp','PageDown'].includes(event.key)){
        event.preventDefault();move(event.key==='ArrowUp'||event.key==='PageUp'?1:-1,false,event.shiftKey||event.key.startsWith('Page'));
      }else if(event.key==='Home'&&min()!==undefined){event.preventDefault();resetGuard.invalidate();controller.edit(String(min()));}
      else if(event.key==='End'&&max()!==undefined){event.preventDefault();resetGuard.invalidate();controller.edit(String(max()));}
      else if(event.key==='Enter')commit();
    });
    function wheel(event:WheelEvent){
      if(event.defaultPrevented||!event.cancelable||blocked()||!options.wheel||event.ctrlKey||event.metaKey||!Number.isFinite(event.deltaY)||!Number.isFinite(event.deltaX)||Math.abs(event.deltaY)<=Math.abs(event.deltaX))return;
      if(options.wheel!=='hover'&&!input.matches(':focus'))return;
      const loop=Boolean(options.wheelLoop&&min()!==undefined&&max()!==undefined);
      if(move(event.deltaY<0?1:-1,loop))event.preventDefault();
    }
    control.addEventListener('wheel',wheel,{passive:false});scope.add(()=>control.removeEventListener('wheel',wheel));
    const changed=()=>{arrangeAndSync();};media?.addEventListener('change',changed);scope.add(()=>media?.removeEventListener('change',changed));
    present();
  }catch(cause){scope.dispose();throw cause;}
  return {element:root,input,get value(){return state().value;},stepUp:()=>move(1),stepDown:()=>move(-1),focus(){if(!scope.disposed)input.focus({preventScroll:true});},update(patch){
    if(scope.disposed)return;
    options={...options,...patch};
    if('value'in patch)resetGuard.invalidate();
    if(options.disabled||options.readonly||invalidRange()||'value'in patch)editing?.cancel();
    // Update DOM flags before publishing a configuration snapshot.
    input.disabled=Boolean(options.disabled||invalidRange());input.readOnly=Boolean(options.readonly);
    controller.configure({...options,onChange:value=>options.onChange?.(value)});
    if('value'in patch&&parseNumber(state().draft)!==finiteNumber(patch.value))controller.setValue(finiteNumber(patch.value));
    present();
  },destroy:scope.dispose};
}
