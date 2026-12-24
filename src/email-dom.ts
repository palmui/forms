import {createCleanupScope,createStore,listenFormReset,type ReadableStore} from '@palmui/core';
import {cleanEmail,emailParts,emailDomain,emailDomains,emailSuggestions,validEmail} from './email.js';
import { createEmailSuggestionPopup, type EmailSuggestionPopupOptions } from './email-popup.js';
import {assertTextInput,assertHiddenValue,claim,on,preserveAttributes,preserveValidity,blocked,bindTextEditing,createResetGuard} from './dom-lifecycle.js';

export interface EmailBindingOptions {
  input:HTMLInputElement;
  value?:string|undefined;
  domains?:readonly string[]|undefined;
  defaultDomain?:string|undefined;
  suggestDomains?:boolean|undefined;
  /** Optional themed combobox. Without this option, plain mode keeps its native datalist. */
  suggestionPopup?:EmailSuggestionPopupOptions|undefined;
  /** Combined mode requires a text editor and canonical hidden field. A custom picker may use setDomain instead of a native select. */
  composed?:boolean|undefined;
  domain?:HTMLSelectElement|undefined;
  hidden?:HTMLInputElement|undefined;
  onChange?:(state:EmailState)=>void;
}
export interface EmailState {readonly value:string;readonly localPart:string;readonly domain:string;readonly valid:boolean}
export interface EmailBinding extends ReadableStore<EmailState>{setValue(value:string):void;setDomain(domain:string):void;focus():void;destroy():void;}
let sequence=0;
export function mountEmailInput(options:EmailBindingOptions):EmailBinding{
  const {input,domain,hidden}=options,combined=!!domain||options.composed===true,doc=input.ownerDocument;
  assertTextInput(input,combined?['text','search']:['email','text','search']);
  if(combined!==!!hidden)throw new TypeError('Combined email requires a hidden value');
  if(input.multiple)throw new TypeError('Email binding accepts a single address');
  if(hidden)assertHiddenValue(input,hidden);
  if(domain&&(domain.ownerDocument!==doc||domain.form!==input.form||domain.name))throw new TypeError('Domain selector must be unnamed and share the form owner');
  const scope=createCleanupScope(),presets=emailDomains(options.domains??(domain?[...domain.options].map(item=>item.value):[]));
  const baseline=options.value??(hidden?hidden.value:input.value);
  const initialDomain=emailParts(baseline).domain||emailDomain(options.defaultDomain??domain?.value??'')||presets[0]||'';
  let selectedDomain=initialDomain,disposed=false,list:HTMLDataListElement|undefined,popup:ReturnType<typeof createEmailSuggestionPopup>|undefined,editing:ReturnType<typeof bindTextEditing>|undefined;
  function make(value:string):EmailState{
    const parts=emailParts(value);
    return Object.freeze({value,localPart:parts.localPart,domain:parts.domain||selectedDomain,valid:blocked(input)||(!value&&!input.required)||validEmail(value)});
  }
  const store=createStore<EmailState>(make(baseline));
  function sync(){
    if(disposed)return;
    const state=store.getSnapshot(),display=combined?state.localPart:state.value;
    if(!editing?.composing&&input.value!==display)input.value=display;
    if(hidden){hidden.value=state.value;hidden.disabled=input.matches(':disabled');}
    input.setCustomValidity(state.valid?'':'Введите корректный email.');
    if(domain){
      const values=[...new Set([...presets,selectedDomain].filter(Boolean))];
      if(values.length!==domain.options.length||values.some((value,i)=>value!==domain.options[i]?.value)){
        domain.replaceChildren(...values.map(value=>{const option=doc.createElement('option');option.value=value;option.textContent=value;return option;}));
      }
      domain.value=selectedDomain;domain.disabled=blocked(input);
    }
    popup?.refresh();
    if(list)list.replaceChildren(...emailSuggestions(state.value,presets).map(item=>{const option=doc.createElement('option');option.value=item.address;return option;}));
  }
  function publish(value:string,notify:boolean){
    if(disposed)return;
    resetGuard.invalidate();const previous=store.getSnapshot(),next=make(value);
    if(next.value!==previous.value||next.domain!==previous.domain||next.valid!==previous.valid)store.setSnapshot(next);
    sync();if(notify&&next.value!==previous.value&&!disposed&&store.getSnapshot()===next)options.onChange?.(next);
  }
  function external(value:string,notify=false){
    editing?.cancel();const parts=emailParts(value);
    if(value.includes('@'))selectedDomain=parts.domain;
    publish(value,notify);
  }
  function setDomain(raw:string,notify=false){
    if(disposed||!combined)return;
    const next=emailDomain(raw);
    if(!next)throw new RangeError('Invalid email domain');
    editing?.cancel();selectedDomain=next;
    const local=store.getSnapshot().localPart;
    publish(local?local+'@'+next:'',notify);
  }
  function edit(){
    const raw=cleanEmail(input.value),parts=emailParts(raw);
    if(raw.includes('@'))selectedDomain=emailDomain(parts.domain)||parts.domain;
    publish(combined?(parts.localPart?parts.localPart+(selectedDomain?'@'+selectedDomain:''):''):raw,true);
  }
  const resetGuard=createResetGuard(()=>{selectedDomain=initialDomain;external(baseline,true);popup?.dismiss();},sync);
  try{
    claim(scope,[input,...(domain?[domain]:[]),...(hidden?[hidden]:[])]);
    scope.add(store.destroy);preserveValidity(scope,input);
    if(hidden)preserveAttributes(scope,hidden,['disabled']);
    if(domain){
      const children=[...domain.childNodes],value=domain.value;
      preserveAttributes(scope,domain,['disabled']);
      scope.add(()=>{domain.replaceChildren(...children);domain.value=value;});
      on(scope,domain,'change',()=>{if(blocked(input)){sync();return;}setDomain(domain.value,true);});
    }else if(!combined&&options.suggestDomains!==false&&presets.length&&options.suggestionPopup){
      popup=createEmailSuggestionPopup(input,options.suggestionPopup,presets,()=>store.getSnapshot().value,()=>editing?.composing??false,address=>publish(address,true));
      scope.add(popup.destroy);
    }else if(!combined&&options.suggestDomains!==false&&presets.length){
      preserveAttributes(scope,input,['list']);
      const tree=input.getRootNode() as Partial<Document|ShadowRoot>;
      list=doc.createElement('datalist');do{list.id='palm-ui-email-domains-'+ ++sequence;}while(tree.getElementById?.(list.id));
      input.after(list);scope.add(()=>list?.remove());input.setAttribute('list',list.id);
    }
    editing=bindTextEditing(scope,input,edit,sync,resetGuard.invalidate);
    scope.add(listenFormReset(input,resetGuard));
    sync();
  }catch(error){scope.dispose();throw error;}
  return {getSnapshot:store.getSnapshot,subscribe:store.subscribe,setValue(value){if(!disposed)external(value);},setDomain:raw=>setDomain(raw),focus(){if(!disposed)input.focus();},destroy(){if(disposed)return;disposed=true;editing?.cancel();scope.dispose();}};
}
