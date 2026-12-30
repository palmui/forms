import { textLimit } from './length.js';
import { fieldCounter } from './input-model.js';
import { mountTextInput, type TextInputOptions, type TextInputBinding, type FieldAppearance, type TextFieldSize } from './text-input.js';
export interface FieldOptions {
  id?:string|undefined; labelId?:string|undefined; label:string; hint?:string|undefined; error?:string|undefined; required?:boolean|undefined;
  appearance?:FieldAppearance|undefined;size?:TextFieldSize|undefined;variant?:'standard'|'underline'|undefined;underlineOrigin?:'left'|'center'|'right'|undefined;
  maxlength?:number|undefined;counter?:false|'text'|'progress'|undefined;value?:string|undefined;
  /** Live announcement when the limit is reached. The {limit} token is replaced with the maximum length. */
  limitMessage?:string|undefined;
}
export interface FieldContext {id:string;describedBy:string|undefined;invalid:boolean;maxlength:number|undefined}
export interface FieldBinding {
  readonly element:HTMLDivElement;readonly control:HTMLDivElement;readonly context:FieldContext;
  update(options:Partial<FieldOptions>):void;destroy():void;
}
let sequence=0;
function make<K extends keyof HTMLElementTagNameMap>(document:Document,tag:K,classes=''):HTMLElementTagNameMap[K]{const element=document.createElement(tag);element.className=classes;return element;}

/** Field owns presentation only. Mount the actual control in binding.control. */
export function mountField(host:HTMLElement,initial:FieldOptions):FieldBinding {
  const document=host.ownerDocument;let generated:string;do{generated='palm-field-'+(++sequence);}while(document.getElementById(generated));
  let options={...initial},disposed=false;
  const root=make(document,'div','palm-ui-field'),label=make(document,'label','palm-ui-field__label'),text=document.createTextNode('');
  const star=make(document,'span','palm-ui-field__required');star.textContent=' *';star.setAttribute('aria-hidden','true');label.append(text);
  // display:contents is used for the standard slot; underline needs the actual wrapper.
  const control=make(document,'div'),underline=make(document,'span','palm-ui-field__underline');underline.setAttribute('aria-hidden','true');
  const footer=make(document,'div','palm-ui-field__footer'),message=make(document,'span'),counter=make(document,'div','palm-ui-field-counter');
  const track=make(document,'span','palm-ui-field-counter__track'),fill=make(document,'span','palm-ui-field-counter__fill'),count=make(document,'span','palm-ui-field-counter__text'),status=make(document,'span','palm-ui-field-counter__status');
  track.setAttribute('aria-hidden','true');track.append(fill);status.setAttribute('role','status');counter.append(count,status);
  root.append(label,control);host.append(root);
  function context():FieldContext {
    const id=options.id??generated,limit=textLimit(options.maxlength),show=Boolean(options.counter&&limit!==undefined);
    const describedBy=[options.error?id+'-error':options.hint?id+'-hint':'',show?id+'-counter':''].filter(Boolean).join(' ')||undefined;
    return {id,describedBy,invalid:Boolean(options.error),maxlength:limit};
  }
  function render(){
    const ctx=context(),variant=options.variant??'standard';
    root.className='palm-ui-field palm-ui-field-appearance--'+(options.appearance??'filled')+' palm-ui-field--'+variant+(options.size?' palm-ui-field-size--'+options.size:'');
    if(ctx.invalid)root.dataset.invalid='true';else delete root.dataset.invalid;
    text.data=options.label;label.htmlFor=ctx.id;if(options.labelId)label.id=options.labelId;else label.removeAttribute('id');
    if(options.required){if(star.parentNode!==label)label.append(star);}else star.remove();
    control.className=variant==='underline'?'palm-ui-field__control':'';
    control.style.display=variant==='standard'?'contents':'';
    if(variant==='underline'){underline.dataset.origin=options.underlineOrigin??'center';if(underline.parentNode!==control)control.append(underline);}else underline.remove();
    if(options.error||options.hint){
      message.className=options.error?'palm-ui-field__error':'palm-ui-field__hint';message.id=ctx.id+(options.error?'-error':'-hint');message.textContent=options.error||options.hint||'';
      if(options.error)message.setAttribute('aria-live','polite');else message.removeAttribute('aria-live');
      if(message.parentNode!==footer)footer.prepend(message);
    }else message.remove();
    if(options.counter&&ctx.maxlength!==undefined){
      const n=(options.value??'').length,limit=ctx.maxlength,s=fieldCounter(n,limit);
      counter.dataset.mode=options.counter;if(s.state)counter.dataset.state=s.state;else delete counter.dataset.state;
      if(options.counter==='progress'){fill.style.transform='scaleX('+s.ratio+')';if(track.parentNode!==counter)counter.prepend(track);}else track.remove();
      count.id=ctx.id+'-counter';count.textContent=n+' / '+limit;
      status.textContent=n>=limit?(options.limitMessage??'Достигнут лимит: {limit} символов.').replaceAll('{limit}',String(limit)):'';
      if(counter.parentNode!==footer)footer.append(counter);
    }else counter.remove();
    if(footer.childElementCount){if(footer.parentNode!==root)root.append(footer);}else footer.remove();
  }
  render();
  return {element:root,control,get context(){return context();},update(patch){if(disposed)return;options={...options,...patch};render();},destroy(){if(disposed)return;disposed=true;root.remove();}};
}

export interface InputFieldOptions extends Omit<FieldOptions,'value'>,Omit<TextInputOptions,'size'|'id'|'maxlength'|'invalid'|'describedBy'|'required'|'value'> {value?:string|undefined}
export interface InputFieldBinding extends Omit<TextInputBinding,'element'|'update'> {
  readonly element:HTMLDivElement;update(options:Partial<InputFieldOptions>):void;
}
/** Compose label, validity, optional counter and a stable input shell. */
export function mountInputField(host:HTMLElement,initial:InputFieldOptions):InputFieldBinding{
  let options={...initial},disposed=false;
  const field=mountField(host,initial);
  const changed=(value:string)=>{options={...options,value};field.update({value});options.onChange?.(value);};
  let control:TextInputBinding;
  try{control=mountTextInput(field.control,{...options,size:undefined,...field.context,onChange:changed});}catch(cause){field.destroy();throw cause;}
  field.update({value:control.value});
  return {element:field.element,input:control.input,leading:control.leading,trailing:control.trailing,get value(){return control.value;},get displayValue(){return control.displayValue;},focus:control.focus,setAdornments:control.setAdornments,
    update(patch){if(disposed)return;options={...options,...patch};field.update(options);control.update({...patch,size:undefined,...field.context,onChange:changed});options.value=control.value;field.update({value:control.value});},
    destroy(){if(disposed)return;disposed=true;try{control.destroy();}finally{field.destroy();}}
  };
}
