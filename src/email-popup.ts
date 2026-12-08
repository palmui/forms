import { createCleanupScope, listenToViewport, observeAnchorVisibility, viewportBounds, type CleanupScope } from '@palmui/core';
import { selectPopupGeometry } from '@palmui/select';
import { emailSuggestions, type EmailSuggestion } from './email.js';
import { blocked, on, preserveAttributes } from './dom-lifecycle.js';

export interface EmailSuggestionPopupOptions {
  /** Connected frame containing the editable input; the panel inherits its theme. */
  anchor: HTMLElement;
  label?: string | undefined;
  appearance?: 'subtle'|'filled'|'transparent'|'transparent-strong'|'borderless'|'borderless-raised'|undefined;
}
let sequence=0;
export function createEmailSuggestionPopup(input:HTMLInputElement,options:EmailSuggestionPopupOptions,presets:readonly string[],value:()=>string,isComposing:()=>boolean,complete:(address:string)=>void) {
  const {anchor}=options,doc=input.ownerDocument,view=doc.defaultView;
  if(!view||!anchor.isConnected||anchor.ownerDocument!==doc||!anchor.contains(input))throw new Error('Email suggestion anchor must contain the connected input');
  const scope=createCleanupScope();
  let activeScope:CleanupScope|undefined,disposed=false,visible=false,focused=input.matches(':focus'),composing=false,dismissed:string|undefined,previousValue=value(),active=0;
  let candidates:EmailSuggestion[]=[];
  const host=doc.createElement('div'),panel=doc.createElement('div'),list=doc.createElement('ul');
  host.className='palm-ui-selectbox palm-ui-email-input__suggestions-host palm-ui-field-appearance--'+(options.appearance??'filled');host.dataset.variant='alternative';
  panel.className='palm-ui-selectbox-dropdown palm-ui-alternative-select-content palm-ui-email-input__suggestions';
  list.className='dropdown-options';list.setAttribute('role','listbox');list.setAttribute('aria-label',options.label??'Домен email');
  do{list.id='palm-ui-email-suggestions-'+ ++sequence;}while(doc.getElementById(list.id));
  const topLayer=typeof panel.showPopover==='function';
  if(topLayer)panel.setAttribute('popover','manual');
  panel.append(list);host.append(panel);
  function close(){
    if(!visible)return;
    visible=false;const previous=activeScope;activeScope=undefined;
    try{previous?.dispose();}finally{
      if(topLayer&&panel.matches(':popover-open'))panel.hidePopover();
      host.remove();
      input.setAttribute('aria-expanded','false');input.removeAttribute('aria-controls');input.removeAttribute('aria-activedescendant');
    }
  }
  function dismiss(){dismissed=value();close();}
  function position(){
    if(!visible||disposed)return;
    const rect=anchor.getBoundingClientRect(),viewport=viewportBounds(view!);
    if(!anchor.isConnected||rect.bottom<=viewport.top||rect.top>=viewport.top+viewport.height||rect.right<=viewport.left||rect.left>=viewport.left+viewport.width){dismiss();return;}
    const geometry=selectPopupGeometry({anchor:rect,viewport,popupWidth:panel.getBoundingClientRect().width,popupHeight:panel.offsetHeight,fitContent:true});
    Object.assign(panel.style,{left:geometry.left+'px',top:geometry.top+'px',width:geometry.width+'px',maxHeight:geometry.maxHeight+'px',transform:geometry.transform??''});
    panel.dataset.placement=geometry.placement;
  }
  function highlight(index:number,scroll=false){
    active=index;
    for(const [i,row] of Array.from(list.children).entries()){
      const selected=i===active;row.classList.toggle('is-highlighted',selected);
      row.toggleAttribute('data-highlighted',selected);row.setAttribute('aria-selected',String(selected));
    }
    const row=list.children[active] as HTMLElement|undefined;
    if(row&&visible){
      input.setAttribute('aria-activedescendant',row.id);
      if(scroll){const bounds=list.getBoundingClientRect(),item=row.getBoundingClientRect();
        if(item.top<bounds.top)list.scrollTop-=bounds.top-item.top;
        else if(item.bottom>bounds.bottom)list.scrollTop+=item.bottom-bounds.bottom;}
    }
  }
  function render(){
    list.replaceChildren(...candidates.map((item,index)=>{
      const row=doc.createElement('li'),label=doc.createElement('span');
      row.className='palm-ui-selectbox-option';row.id=list.id+'-'+index;row.dataset.index=String(index);row.tabIndex=-1;
      row.setAttribute('role','option');row.setAttribute('aria-disabled','false');
      label.className='option-label';label.textContent=item.address;row.append(label);return row;
    }));
    list.scrollTop=0;panel.style.width='';panel.style.maxHeight='';highlight(active);
  }
  function show(){
    if(visible)return;
    visible=true;activeScope=createCleanupScope();
    try{
      anchor.after(host);
      if(topLayer)panel.showPopover();
      input.setAttribute('aria-expanded','true');input.setAttribute('aria-controls',list.id);
      const outside=(event:Event)=>{const path=event.composedPath();if(!path.includes(anchor)&&!path.includes(panel))dismiss();};
      doc.addEventListener('pointerdown',outside,true);activeScope.add(()=>doc.removeEventListener('pointerdown',outside,true));
      activeScope.add(listenToViewport(view!,position,event=>{if(!event.composedPath().includes(panel))position();},position));
      activeScope.add(observeAnchorVisibility(anchor,dismiss));
      const observer=view!.ResizeObserver?new view!.ResizeObserver(position):undefined;
      observer?.observe(anchor);observer?.observe(panel);activeScope.add(()=>observer?.disconnect());
      highlight(active);position();
    }catch(error){close();throw error;}
  }
  function refresh(){
    if(disposed)return;
    const current=value();
    if(current!==previousValue){previousValue=current;if(dismissed!==current)dismissed=undefined;}
    const next=blocked(input)||composing||isComposing()?[]:emailSuggestions(current,presets);
    const changed=next.length!==candidates.length||next.some((item,index)=>item.address!==candidates[index]?.address);
    if(changed){candidates=next;active=0;}
    if(!focused||dismissed===current||!candidates.length){close();return;}
    if(changed||!visible)render();
    if(!visible)show();else position();
  }
  function choose(index:number){
    const candidate=candidates[index];
    if(!visible||!candidate||blocked(input)||composing||isComposing())return;
    dismissed=candidate.address;close();complete(candidate.address);
    if(!disposed)input.focus({preventScroll:true});
  }
  function key(event:KeyboardEvent){
    if(event.defaultPrevented||event.isComposing||composing||isComposing()||blocked(input)||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
    if(event.key==='Tab'){dismiss();return;}
    if(event.key==='Escape'&&visible){event.preventDefault();event.stopPropagation();dismiss();return;}
    if(event.key==='Enter'&&visible){event.preventDefault();event.stopPropagation();choose(active);return;}
    if((event.key==='ArrowDown'||event.key==='ArrowUp')&&focused&&candidates.length){
      event.preventDefault();const step=event.key==='ArrowDown'?1:-1;
      if(!visible){dismissed=undefined;refresh();highlight(step===1?0:candidates.length-1,true);}
      else highlight((active+step+candidates.length)%candidates.length,true);
    }
  }
  function rowIndex(event:Event){
    const target=event.target;
    if(!(target instanceof view!.Element))return -1;
    const row=target.closest<HTMLElement>('[data-index]');
    return row&&list.contains(row)?Number(row.dataset.index):-1;
  }
  function destroy(){if(disposed)return;disposed=true;try{close();}finally{scope.dispose();host.remove();}}
  try{
    preserveAttributes(scope,input,['type','list','role','aria-autocomplete','aria-expanded','aria-controls','aria-activedescendant','aria-haspopup']);
    input.type='text';input.removeAttribute('list');input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-haspopup','listbox');input.setAttribute('aria-expanded','false');input.removeAttribute('aria-controls');input.removeAttribute('aria-activedescendant');
    on(scope,input,'focus',()=>{focused=true;dismissed=undefined;refresh();});
    on(scope,input,'blur',()=>{focused=false;dismiss();});
    on(scope,input,'compositionstart',()=>{composing=true;close();});
    on(scope,input,'compositionend',()=>{composing=false;});
    on(scope,input,'keydown',key);
    on(scope,list,'pointerdown',event=>{if(rowIndex(event)>=0)event.preventDefault();});
    on(scope,list,'pointermove',event=>{const index=rowIndex(event);if(event.pointerType!=='touch'&&index>=0)highlight(index);});
    on(scope,list,'click',event=>{const index=rowIndex(event);if(index>=0)choose(index);});
  }catch(error){destroy();throw error;}
  return {refresh,dismiss,destroy};
}
