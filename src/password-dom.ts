import {createCleanupScope,listenFormReset,type ReadableStore} from '@palmui/core';
import {createPasswordAssessment} from './password-assessment.js';
import {localPasswordEstimator} from './password-presentation.js';
import type {PasswordStrengthEstimator,PasswordStrengthState} from './password.types.js';
import {assertTextInput,claim,on,preserveAttributes,blocked,bindTextEditing,createResetGuard} from './dom-lifecycle.js';

export interface PasswordBindingOptions {
  input: HTMLInputElement;
  toggle?: HTMLButtonElement|undefined;
  strength?: boolean|undefined;
  estimator?: PasswordStrengthEstimator|undefined;
  debounce?: number|undefined;
  userInputs?: readonly string[]|undefined;
  showLabel?: string|undefined;
  hideLabel?: string|undefined;
  onStrengthChange?: ((state:PasswordStrengthState)=>void)|undefined;
}
export interface PasswordBinding extends ReadableStore<PasswordStrengthState>{setValue(value:string):void;setVisible(visible:boolean):void;focus():void;destroy():void;}
let sequence=0;
export function mountPasswordInput(options:PasswordBindingOptions):PasswordBinding{
  const {input,toggle}=options;
  assertTextInput(input,['password','text']);
  if(toggle&&(toggle.ownerDocument!==input.ownerDocument||toggle.type!=='button'))throw new TypeError('Password toggle must be type=button in the same document');
  const scope=createCleanupScope(),assessment=createPasswordAssessment(),baseline=input.value;
  let disposed=false,visible=false,accepted=input.value,editing:ReturnType<typeof bindTextEditing>|undefined;
  function setVisible(next:boolean){
    if(disposed)return;
    const selection=[input.selectionStart,input.selectionEnd,input.selectionDirection] as const;
    visible=next;input.type=visible?'text':'password';
    if(selection[0]!==null&&selection[1]!==null)input.setSelectionRange(selection[0],selection[1],selection[2]??'none');
    if(toggle){toggle.setAttribute('aria-pressed',String(visible));toggle.setAttribute('aria-label',visible?options.hideLabel??'Скрыть пароль':options.showLabel??'Показать пароль');toggle.disabled=input.matches(':disabled');}
  }
  function evaluate(){if(!disposed)assessment.evaluate(input.value,{enabled:options.strength!==false,debounce:options.debounce,estimator:options.estimator??localPasswordEstimator,userInputs:options.userInputs});}
  function edit(){resetGuard.invalidate();accepted=input.value;evaluate();}
  function restore(){if(!disposed)input.value=accepted;}
  const resetGuard=createResetGuard(()=>{editing?.cancel();accepted=baseline;input.value=baseline;setVisible(false);evaluate();},()=>{if(!editing?.composing)restore();});
  try{
    claim(scope,[input,...(toggle?[toggle]:[])]);scope.add(assessment.destroy);
    preserveAttributes(scope,input,['type','id']);
    scope.add(()=>{accepted='';});
    if(toggle){
      preserveAttributes(scope,toggle,['aria-label','aria-pressed','aria-controls','disabled']);
      if(!input.id){
        const tree=input.getRootNode() as Document|ShadowRoot;
        let id:string;do{id='palm-ui-password-'+ ++sequence;}while(tree.getElementById(id));
        input.id=id;
      }
      toggle.setAttribute('aria-controls',input.id);
      on(scope,toggle,'pointerdown',event=>{if(input.matches(':focus'))event.preventDefault();});
      on(scope,toggle,'click',()=>{if(!input.matches(':disabled'))setVisible(!visible);});
    }
    scope.add(assessment.subscribe(()=>options.onStrengthChange?.(assessment.getSnapshot())));
    editing=bindTextEditing(scope,input,edit,restore,resetGuard.invalidate);
    scope.add(listenFormReset(input,resetGuard));
    setVisible(false);evaluate();
  }catch(error){scope.dispose();throw error;}
  return {getSnapshot:assessment.getSnapshot,subscribe:assessment.subscribe,setValue(value){if(disposed)return;resetGuard.invalidate();editing?.cancel();accepted=value;input.value=value;evaluate();},setVisible,focus(){if(!disposed)input.focus();},destroy(){if(disposed)return;disposed=true;editing?.cancel();scope.dispose();}};
}
