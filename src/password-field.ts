import {createCleanupScope,listenFormReset} from '@palmui/core';
import {mountField,type FieldOptions} from './field.js';
import {mountTextInput,type TextInputBinding} from './text-input.js';
import {createPasswordAssessment} from './password-assessment.js';
import {localPasswordEstimator,passwordStrengthPresentation,type PasswordStrengthLabels} from './password-presentation.js';
import type {PasswordStrengthEstimator,PasswordStrengthState} from './password.types.js';

export interface PasswordFieldOptions extends Omit<FieldOptions,'label'> {
  label?:string|undefined;name?:string|undefined;form?:string|undefined;placeholder?:string|undefined;autocomplete?:string|undefined;
  disabled?:boolean|undefined;readonly?:boolean|undefined;visible?:boolean|undefined;
  showIcon?:boolean|undefined;showToggle?:boolean|undefined;showStrength?:boolean|undefined;
  strengthVariant?:'segments'|'progress'|undefined;strengthDebounce?:number|undefined;
  strengthEstimator?:PasswordStrengthEstimator|undefined;userInputs?:readonly string[]|undefined;
  strengthLabel?:string|undefined;strengthLabels?:PasswordStrengthLabels|undefined;showPasswordLabel?:string|undefined;hidePasswordLabel?:string|undefined;
  onChange?:((value:string)=>void)|undefined;onVisibleChange?:((visible:boolean)=>void)|undefined;onStrengthChange?:((state:PasswordStrengthState)=>void)|undefined;
}
export interface PasswordFieldBinding {
  readonly element:HTMLDivElement;readonly input:HTMLInputElement;readonly value:string;readonly visible:boolean;readonly strength:PasswordStrengthState;
  update(options:Partial<PasswordFieldOptions>):void;setVisible(visible:boolean):void;focus():void;destroy():void;
}
// Tabler Icons, MIT.
const paths={"lock":["M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6","M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0","M8 11v-4a4 4 0 1 1 8 0v4"],"eye":["M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0","M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6"],"eyeOff":["M10.585 10.587a2 2 0 0 0 2.829 2.828","M16.681 16.673a8.717 8.717 0 0 1 -4.681 1.327c-3.6 0 -6.6 -2 -9 -6c1.272 -2.12 2.712 -3.678 4.32 -4.674m2.86 -1.146a9.055 9.055 0 0 1 1.82 -.18c3.6 0 6.6 2 9 6c-.666 1.11 -1.379 2.067 -2.138 2.87","M3 3l18 18"]};
function glyph(document:Document,name:keyof typeof paths){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 for(const [key,value] of Object.entries({width:'16',height:'16',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 for(const d of paths[name]){const path=document.createElementNS(ns,'path');path.setAttribute('d',d);svg.append(path);}return svg;
}
function make<K extends keyof HTMLElementTagNameMap>(document:Document,tag:K,classes=''):HTMLElementTagNameMap[K]{const element=document.createElement(tag);element.className=classes;return element;}
function attr(element:Element,name:string,value:string|undefined){if(value===undefined)element.removeAttribute(name);else element.setAttribute(name,value);}

/** Compose the independent text editor and field; assessment owns only score/status. */
export function mountPasswordField(host:HTMLElement,initial:PasswordFieldOptions={}):PasswordFieldBinding {
 const document=host.ownerDocument,scope=createCleanupScope();
 let options={...initial},disposed=false,visible=Boolean(initial.visible);
 const root=make(document,'div','palm-ui-password-input');host.append(root);scope.add(()=>root.remove());
 const assessment=createPasswordAssessment();scope.add(assessment.destroy);
 const field=mountField(root,{...initial,label:initial.label??'Пароль'});scope.add(field.destroy);
 const toggle=make(document,'button','palm-ui-input-action palm-ui-password-input__toggle');toggle.type='button';
 const lock=glyph(document,'lock'),eye=glyph(document,'eye'),eyeOff=glyph(document,'eyeOff');
 const strength=make(document,'div','palm-ui-password-strength'),meter=make(document,'div');
 const description=make(document,'span','palm-ui-password-strength__description'),caption=make(document,'span'),score=make(document,'span','palm-ui-password-strength__value');
 description.setAttribute('aria-live','polite');description.setAttribute('aria-atomic','true');description.append(caption,score);strength.append(meter,description);
 const fill=make(document,'span','palm-ui-password-strength__fill');fill.setAttribute('aria-hidden','true');
 const bars=Array.from({length:4},()=>{const span=make(document,'span');span.setAttribute('aria-hidden','true');return span;});
 let editor:TextInputBinding;
 function editorOptions(){const ctx=field.context;return {...options,...ctx,type:visible?'text' as const:'password' as const,autocomplete:options.autocomplete??'current-password',describedBy:[ctx.describedBy,options.showStrength!==false?ctx.id+'-strength':undefined].filter(Boolean).join(' ')||undefined,onChange:changed};}
 function evaluate(){assessment.evaluate(editor.value,{enabled:options.showStrength!==false,debounce:options.strengthDebounce,estimator:options.strengthEstimator??localPasswordEstimator,userInputs:options.userInputs});}
 function changed(value:string){if(disposed)return;options.value=value;field.update({value});evaluate();options.onChange?.(value);}
 try{editor=mountTextInput(field.control,editorOptions());scope.add(editor.destroy);}catch(cause){scope.dispose();throw cause;}
 const input=editor.input;input.autocapitalize='none';input.spellcheck=false;
 function renderStrength(){
   const state=assessment.getSnapshot(),view=passwordStrengthPresentation(state,options.strengthLabels),variant=options.strengthVariant??'segments',label=options.strengthLabel??'Надёжность пароля';
   strength.dataset.status=state.status;strength.dataset.variant=variant;attr(strength,'data-score',state.score===null?undefined:String(state.score));
   meter.className='palm-ui-password-strength__'+(variant==='progress'?'progress':'bars');
   attr(meter,'role',state.score===null?undefined:'meter');attr(meter,'aria-label',state.score===null?undefined:label);attr(meter,'aria-valuemin',state.score===null?undefined:'0');attr(meter,'aria-valuemax',state.score===null?undefined:'4');attr(meter,'aria-valuenow',state.score===null?undefined:String(state.score));attr(meter,'aria-valuetext',state.score===null?undefined:view.text);attr(meter,'aria-busy',state.status==='pending'?'true':undefined);
   if(variant==='progress'){if(fill.parentNode!==meter)meter.replaceChildren(fill);fill.style.transform='scaleX('+view.ratio+')';}
   else{if(bars[0]!.parentNode!==meter)meter.replaceChildren(...bars);bars.forEach((bar,index)=>bar.toggleAttribute('data-filled',index<view.level));}
   description.id=field.context.id+'-strength';caption.textContent=label;score.textContent=view.text;
 }
 function presentation(){
   root.toggleAttribute('data-disabled',Boolean(options.disabled));
   toggle.disabled=input.matches(':disabled');toggle.setAttribute('aria-controls',input.id);toggle.setAttribute('aria-pressed',String(visible));
   toggle.setAttribute('aria-label',visible?options.hidePasswordLabel??'Скрыть пароль':options.showPasswordLabel??'Показать пароль');
   const icon=visible?eyeOff:eye;if(toggle.firstChild!==icon)toggle.replaceChildren(icon);
   editor.setAdornments(options.showIcon===false?null:lock,options.showToggle===false?null:toggle);
   if(options.showStrength!==false){renderStrength();if(strength.parentNode!==root)root.append(strength);}else strength.remove();
 }
 function setVisible(next:boolean,notify=false){
   if(disposed||visible===next)return;
   visible=next;
   const start=input.selectionStart,end=input.selectionEnd,direction=input.selectionDirection;
   editor.update({type:next?'text':'password'});presentation();
   if(start!==null&&end!==null)input.setSelectionRange(start,end,direction??'none');
   if(notify&&!disposed)options.onVisibleChange?.(next);
 }
 function click(){if(!input.matches(':disabled'))setVisible(!visible,true);}
 function preserveFocus(event:PointerEvent){if(document.activeElement===input)event.preventDefault();}
 toggle.addEventListener('click',click);toggle.addEventListener('pointerdown',preserveFocus);
 scope.add(()=>{toggle.removeEventListener('click',click);toggle.removeEventListener('pointerdown',preserveFocus);});
 scope.add(listenFormReset(input,()=>setVisible(false,true)));
 scope.add(assessment.subscribe(()=>{renderStrength();if(!disposed)options.onStrengthChange?.(assessment.getSnapshot());}));
 function destroy(){if(disposed)return;disposed=true;options={};scope.dispose();}
 try{presentation();evaluate();}catch(cause){destroy();throw cause;}
 return {element:root,input,get value(){return disposed?'':editor.value;},get visible(){return visible;},get strength(){return assessment.getSnapshot();},
  focus(){if(!disposed)editor.focus();},setVisible:next=>setVisible(next),update(patch){
    if(disposed)return;
    const previous=options,next={...options,...patch};options=next;
    const shouldEvaluate='value'in patch&&patch.value!==editor.value||previous.showStrength!==next.showStrength||previous.strengthDebounce!==next.strengthDebounce||previous.strengthEstimator!==next.strengthEstimator||previous.userInputs!==next.userInputs;
    field.update({...next,label:next.label??'Пароль',value:'value'in patch?patch.value:editor.value});
    const {value:_value,...config}=editorOptions();
    editor.update({...config,...('value'in patch?{value:patch.value}:{})});
    if('visible'in patch)setVisible(Boolean(patch.visible));
    presentation();if(shouldEvaluate)evaluate();
  },destroy};
}
