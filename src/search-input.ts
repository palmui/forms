import { activeElementInTree, canRestoreFocus, popupGeometry, createCleanupScope, listenOutsideInteraction, listenToViewport, observeAnchorVisibility, viewportBounds, type CleanupScope } from '@palmui/core';
import { mountTextInput, type TextInputOptions, type TextInputBinding, type FieldAppearance } from './text-input.js';
export interface SearchPanelContext {readonly query:string;readonly loading:boolean;close():void}
/** Retained panel content may update without replacing focused controls. */
export interface SearchPanelBinding {update(context:SearchPanelContext):void;destroy():void}
export interface SearchInputOptions extends Omit<TextInputOptions,'mask'|'unmask'|'type'|'ariaLabel'|'onChange'> {
 label?:string|undefined;appearance?:FieldAppearance|undefined;clearable?:boolean|undefined;clearLabel?:string|undefined;dropdownLabel?:string|undefined;
 loading?:boolean|undefined;loadingLabel?:string|undefined;
 /** The caller owns application results and can update the panel independently. */
 renderPanel?:((panel:HTMLElement,context:SearchPanelContext)=>void|(()=>void)|SearchPanelBinding)|undefined;
 renderLeading?:((document:Document)=>Node)|undefined;
 renderClear?:((document:Document)=>Node)|undefined;
 renderShortcut?:((document:Document)=>Node)|undefined;
 onChange?:((query:string)=>void)|undefined;
 onClear?:(()=>void)|undefined;
 onSearch?:((query:string)=>void)|undefined;
}
export interface SearchInputBinding {
 readonly element:HTMLDivElement;readonly input:HTMLInputElement;readonly value:string;readonly open:boolean;
 update(options:Partial<SearchInputOptions>):void;show():void;close(restoreFocus?:boolean):void;focus():void;destroy():void;
}
let sequence=0;
const paths={search:['M3 10a7 7 0 1 0 14 0a7 7 0 0 0 -14 0','M21 21l-6 -6'],x:['M18 6l-12 12','M6 6l12 12'],loader:['M12 3a9 9 0 1 0 9 9']} as const;
function glyph(document:Document,name:keyof typeof paths){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 for(const [key,value] of Object.entries({width:'16',height:'16',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 for(const d of paths[name]){const path=document.createElementNS(ns,'path');path.setAttribute('d',d);svg.append(path);}
 if(name==='loader')svg.classList.add('palm-ui-search-input__loader');return svg;
}
function make<K extends keyof HTMLElementTagNameMap>(document:Document,tag:K,cls=''):HTMLElementTagNameMap[K]{const element=document.createElement(tag);element.className=cls;return element;}
function set(element:Element,name:string,value:string|undefined){if(value===undefined)element.removeAttribute(name);else element.setAttribute(name,value);}

/** The popup uses the Core geometry shared with Select and remains independent of Vue. */
export function mountSearchInput(host:HTMLElement,initial:SearchInputOptions={}):SearchInputBinding{
 const document=host.ownerDocument,view=document.defaultView;
 if(!view||!host.isConnected)throw new Error('SearchInput requires a connected host');
 const scope=createCleanupScope();
 let options={...initial},disposed=false,visible=false,closing=false,restoringFocus=false,popupScope:CleanupScope|undefined;
 let panelCleanup:(()=>void)|undefined,panelBinding:SearchPanelBinding|undefined,panelRenderer:SearchInputOptions['renderPanel'];
 let panelClose:SearchPanelContext['close']|undefined;
 const root=make(document,'div','palm-ui-search-input'),popup=make(document,'div','palm-ui-search-input__dropdown'),status=make(document,'span','palm-ui-search-input__status');
 const clear=make(document,'button','palm-ui-input-action palm-ui-search-input__clear');clear.type='button';
 do{popup.id='palm-search-'+(++sequence);}while((host.getRootNode() as Document|ShadowRoot).getElementById(popup.id));
 popup.setAttribute('role','region');popup.setAttribute('popover','manual');status.setAttribute('role','status');
 host.append(root);scope.add(()=>root.remove());
 let control:TextInputBinding;
 const query=()=>control.value;
 const blocked=()=>Boolean(options.disabled||options.readonly||control.input.matches(':disabled'));
 function canClear(){return options.clearable!==false&&!blocked()&&query()!=='';}
 function releasePanel(){
   const previous=panelBinding,cleanup=panelCleanup;panelBinding=undefined;panelCleanup=undefined;panelRenderer=undefined;
   panelClose=undefined;
   try{previous?.destroy();}finally{cleanup?.();}
 }
 function panelContext(close:SearchPanelContext['close']):SearchPanelContext{
   return {query:query(),loading:Boolean(options.loading),close};
 }
 function refreshPanel(){
   if(!visible||disposed)return;
   const renderer=options.renderPanel;
   if(panelBinding&&panelRenderer===renderer&&panelClose){panelBinding.update(panelContext(panelClose));return;}
   releasePanel();if(!visible||disposed||panelClose)return;
   popup.replaceChildren();
   const closeRenderer=()=>{
     if(panelClose!==closeRenderer)return;
     const active=activeElementInTree(popup);
     const owned=active&&popup.contains(active);
     close();
     // Renderer cleanup may have destroyed the field or moved focus elsewhere.
     if(owned&&!disposed&&!blocked()&&canRestoreFocus(input,active))restoreInput();
   };
   panelClose=closeRenderer;
   const mounted=renderer?.(popup,panelContext(closeRenderer));
   if(panelClose!==closeRenderer){if(typeof mounted==='function')mounted();else mounted?.destroy();return;}
   panelRenderer=renderer;
   if(typeof mounted==='function')panelCleanup=mounted;else if(mounted)panelBinding=mounted;
 }
 function onChange(value:string){
   options.value=value;
   renderPresentation();
   if(visible){refreshPanel();position();}else show();
   options.onChange?.(value);
 }
 try{control=mountTextInput(root,{...options,type:options.clearable===false?'text':'search',ariaLabel:options.label??'Поиск',placeholder:options.placeholder??'Поиск…',autocomplete:'off',onChange});}catch(cause){scope.dispose();throw cause;}
 scope.add(()=>control.destroy());
 const input=control.input;input.enterKeyHint='search';
 let leadingRenderer:SearchInputOptions['renderLeading'],clearRenderer:SearchInputOptions['renderClear'],shortcutRenderer:SearchInputOptions['renderShortcut'];
 let loading:boolean|undefined,leadingNode:Node|undefined,shortcut:Node|undefined;
 function renderPresentation(){
   root.className='palm-ui-search-input palm-ui-field-appearance--'+(options.appearance??'filled');
   set(input,'role',options.clearable===false?'searchbox':undefined);
   set(input,'aria-busy',options.loading?'true':undefined);set(input,'aria-controls',visible?popup.id:undefined);
   popup.setAttribute('aria-label',options.dropdownLabel??'Панель поиска');set(popup,'aria-busy',options.loading?'true':undefined);
   if(loading!==Boolean(options.loading)||leadingRenderer!==options.renderLeading||!leadingNode){
     loading=Boolean(options.loading);leadingRenderer=options.renderLeading;
     leadingNode=loading?glyph(document,'loader'):leadingRenderer?.(document)??glyph(document,'search');
   }
   if(clearRenderer!==options.renderClear||!clear.firstChild){clearRenderer=options.renderClear;clear.replaceChildren(clearRenderer?.(document)??glyph(document,'x'));}
   clear.setAttribute('aria-label',options.clearLabel??'Очистить поиск');
   if(shortcutRenderer!==options.renderShortcut){shortcutRenderer=options.renderShortcut;shortcut=shortcutRenderer?.(document);}
   control.setAdornments(leadingNode,canClear()?clear:!query()?shortcut:undefined);
   if(options.loading){status.textContent=options.loadingLabel??'Поиск…';if(status.parentNode!==root)root.append(status);}else status.remove();
 }
 function position(){
   if(!visible||disposed)return;
   const rect=input.getBoundingClientRect(),viewport=viewportBounds(view!);
   if(!input.isConnected||rect.bottom<=viewport.top||rect.top>=viewport.top+viewport.height||rect.right<=viewport.left||rect.left>=viewport.left+viewport.width){close();return;}
   const geometry=popupGeometry({anchor:rect,viewport});
   Object.assign(popup.style,{left:geometry.left+'px',top:geometry.top+'px',width:geometry.width+'px',maxHeight:geometry.maxHeight+'px',transform:geometry.transform??''});
 }
 function restoreInput(){
   restoringFocus=true;
   try{input.focus({preventScroll:true});}finally{restoringFocus=false;}
 }
 function close(restoreFocus=false){
   if(!visible)return;visible=false;closing=true;
   const previous=popupScope;popupScope=undefined;
   // Cleanup is caller code; a synchronous show must not reuse a popup
   // whose DOM and listeners are still being retired by this close.
   try{try{previous?.dispose();}finally{try{releasePanel();}finally{
     if(typeof popup.hidePopover==='function'&&popup.matches(':popover-open'))popup.hidePopover();
     popup.remove();popup.replaceChildren();set(input,'aria-controls',undefined);
     if(restoreFocus&&!disposed)restoreInput();
   }}}finally{closing=false;}
 }
 function show(){
   if(visible||disposed||closing||restoringFocus||blocked()||!options.renderPanel)return;
   visible=true;popupScope=createCleanupScope();root.append(popup);
   try{
     refreshPanel();if(!visible||disposed)return;
     if(typeof popup.showPopover==='function')popup.showPopover();else popup.removeAttribute('popover');
     popupScope.add(listenOutsideInteraction([root],()=>close()));
     popupScope.add(listenToViewport(view!,position,event=>{if(!event.composedPath().includes(popup))position();},position,[input]));
     popupScope.add(observeAnchorVisibility(input,()=>close()));
     const observer=view!.ResizeObserver?new view!.ResizeObserver(position):undefined;observer?.observe(input);observer?.observe(popup);popupScope.add(()=>observer?.disconnect());
     renderPresentation();position();
   }catch(cause){close();throw cause;}
 }
 function clearValue(){
   if(!canClear()||disposed)return;
   control.update({value:''});options.value='';renderPresentation();
   if(visible){refreshPanel();position();}
   input.focus({preventScroll:true});options.onChange?.('');options.onClear?.();
 }
 function key(event:KeyboardEvent){
   if(event.defaultPrevented||event.isComposing||blocked())return;
   const fromInput=event.target===input;
   if(fromInput&&event.key==='Enter')options.onSearch?.(query());
   if(event.key!=='Escape')return;
   if(fromInput&&canClear()){event.preventDefault();clearValue();}
   else if(visible&&popup.contains(event.target as Node)){event.preventDefault();input.focus({preventScroll:true});}
   close();
 }
 const listeners=[[input,'focus',show],[input,'click',show],[input,'input',show],[root,'keydown',key],[clear,'click',clearValue]] as const;
 try{
   for(const [node,event,callback] of listeners){node.addEventListener(event,callback as EventListener);scope.add(()=>node.removeEventListener(event,callback as EventListener));}
   renderPresentation();
 }catch(cause){scope.dispose();throw cause;}
 return {element:root,input,get value(){return query();},get open(){return visible;},show,close,focus:()=>control.focus(),update(patch){
   if(disposed)return;
   const clearHadFocus=clear.matches(':focus');options={...options,...patch};
   control.update({...patch,type:options.clearable===false?'text':'search',ariaLabel:options.label??'Поиск',placeholder:options.placeholder??'Поиск…',autocomplete:'off',onChange});
   if(blocked()||!options.renderPanel)close();
   renderPresentation();if(visible){refreshPanel();position();}
   // A silent empty query removes Clear. Recover its keyboard focus only
   // when no other element has claimed it (including during panel updates).
   const active=document.activeElement;
   if(clearHadFocus&&!clear.isConnected&&!query()&&!disposed&&input.isConnected&&!blocked()&&(!active||active===document.body||active===document.documentElement)){
     restoreInput();
   }
 },destroy(){if(disposed)return;disposed=true;try{close();}finally{scope.dispose();}}};
}
