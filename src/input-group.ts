import { mountField, type FieldOptions } from './field.js';
import { mountTextInput, type TextInputOptions } from './text-input.js';
export interface InputGroupOptions extends Omit<FieldOptions,'variant'|'underlineOrigin'|'counter'|'value'>,Omit<TextInputOptions,'size'|'id'|'maxlength'|'invalid'|'describedBy'|'required'> {
 showDividers?:boolean|undefined;
}
export interface InputGroupBinding {
 readonly element:HTMLDivElement;readonly input:HTMLInputElement;readonly value:string;
 readonly start:HTMLDivElement;readonly end:HTMLDivElement;
 setSegments(start?:Node|null,end?:Node|null):void;
 update(options:Partial<InputGroupOptions>):void;
 focus():void;destroy():void;
}
let sequence=0;
/** Caller-owned segment content can contain arbitrary controls, including independent Select. */
export function mountInputGroup(host:HTMLElement,initial:InputGroupOptions):InputGroupBinding {
 const document=host.ownerDocument;let options={...initial},disposed=false;
 let labelId:string;do{labelId='palm-input-group-'+(++sequence);}while(document.getElementById(labelId));
 const field=mountField(host,{...options,labelId});
 const set=document.createElement('fieldset');set.className='palm-ui-input-group__fieldset';set.setAttribute('aria-labelledby',labelId);
 const group=document.createElement('div');group.className='palm-ui-input-group palm-ui-input-group--composed';
 const start=document.createElement('div'),end=document.createElement('div');start.className='palm-ui-input-group__segment palm-ui-input-group__segment--start';end.className='palm-ui-input-group__segment palm-ui-input-group__segment--end';
 set.append(group);field.control.append(set);
 const changed=(value:string)=>{options={...options,value};options.onChange?.(value);};
 let input:ReturnType<typeof mountTextInput>;
 try{input=mountTextInput(group,{...options,size:undefined,...field.context,onChange:changed});}catch(cause){field.destroy();throw cause;}
 function render(){
   set.disabled=Boolean(options.disabled);
   for(const [key,value] of [['invalid',Boolean(options.error)],['disabled',Boolean(options.disabled)],['hide-dividers',options.showDividers===false]] as const){
     if(value)group.setAttribute('data-'+key,'true');else group.removeAttribute('data-'+key);
   }
 }
 function segments(a?:Node|null,b?:Node|null){
   if(disposed)return;
   if(a){if(start.firstChild!==a||start.childNodes.length!==1)start.replaceChildren(a);if(start.parentNode!==group)group.prepend(start);}else{start.remove();start.replaceChildren();}
   if(b){if(end.firstChild!==b||end.childNodes.length!==1)end.replaceChildren(b);if(end.parentNode!==group)group.append(end);}else{end.remove();end.replaceChildren();}
 }
 render();
 return {element:field.element,input:input.input,get value(){return input.value;},start,end,setSegments:segments,focus:()=>input.focus(),update(patch){if(disposed)return;options={...options,...patch};field.update({...options,labelId});input.update({...patch,size:undefined,...field.context,onChange:changed});options.value=input.value;render();},destroy(){if(disposed)return;disposed=true;try{input.destroy();}finally{field.destroy();}}};
}
