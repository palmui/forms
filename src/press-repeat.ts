import { createCleanupScope } from '@palmui/core';

export interface PressRepeatOptions {
  disabled():boolean;
  repeat():boolean;
  step():void;
}
export interface PressRepeatBinding {stop():void;destroy():void}
/** One captured primary pointer owns a repeat session. Keyboard activation remains native. */
export function bindPressRepeat(button:HTMLButtonElement,options:PressRepeatOptions):PressRepeatBinding {
  const view=button.ownerDocument.defaultView;
  if(!view)throw new Error('Stepper requires an active document');
  const scope=createCleanupScope();
  let active:ReturnType<typeof createCleanupScope>|undefined,timer:number|undefined,ticks=0,suppressClick=false;
  const blocked=()=>scope.disposed||button.matches(':disabled')||options.disabled();
  function stop(){
    if(timer!==undefined)view!.clearTimeout(timer);
    timer=undefined;const previous=active;active=undefined;previous?.dispose();
  }
  function schedule(delay:number,session:NonNullable<typeof active>){
    timer=view!.setTimeout(()=>{
      timer=undefined;
      if(active!==session)return;
      try{
        if(blocked()||!options.repeat()||!button.isConnected){if(active===session)stop();return;}
        options.step();
        if(active!==session)return;
        ticks++;
        if(!blocked()&&active===session)schedule(Math.max(50,110-ticks*5),session);
        else if(active===session)stop();
      }catch(error){
        if(active===session)stop();
        throw error;
      }
    },delay);
  }
  function down(event:PointerEvent){
    if(blocked()||!event.isPrimary||event.button!==0||event.defaultPrevented)return;
    event.preventDefault();stop();
    suppressClick=options.repeat();
    if(!suppressClick)return;
    const session=createCleanupScope();active=session;ticks=0;
    try{button.setPointerCapture(event.pointerId);}catch{/* Synthetic event. */}
    function end(next:PointerEvent){if(next.pointerId===event.pointerId)stop();}
    function move(next:PointerEvent){
      if(next.pointerId!==event.pointerId)return;
      const rect=button.getBoundingClientRect();
      if(next.clientX<rect.left||next.clientX>rect.right||next.clientY<rect.top||next.clientY>rect.bottom)stop();
    }
    function visibility(){if(button.ownerDocument.hidden)stop();}
    view!.addEventListener('pointerup',end,true);view!.addEventListener('pointercancel',end,true);view!.addEventListener('pointermove',move,true);view!.addEventListener('blur',stop);
    button.ownerDocument.addEventListener('visibilitychange',visibility);
    session.add(()=>{view!.removeEventListener('pointerup',end,true);view!.removeEventListener('pointercancel',end,true);view!.removeEventListener('pointermove',move,true);view!.removeEventListener('blur',stop);button.ownerDocument.removeEventListener('visibilitychange',visibility);if(button.hasPointerCapture(event.pointerId))button.releasePointerCapture(event.pointerId);});
    try{options.step();if(active===session&&!blocked()&&active===session)schedule(400,session);else if(active===session)stop();}catch(cause){if(active===session)stop();throw cause;}
  }
  function click(event:MouseEvent){
    if(event.detail&&suppressClick){suppressClick=false;return;}
    suppressClick=false;
    if(!blocked()&&!event.defaultPrevented)options.step();
  }
  button.addEventListener('pointerdown',down);button.addEventListener('pointerleave',stop);button.addEventListener('lostpointercapture',stop);button.addEventListener('click',click);
  scope.add(()=>{button.removeEventListener('pointerdown',down);button.removeEventListener('pointerleave',stop);button.removeEventListener('lostpointercapture',stop);button.removeEventListener('click',click);});
  scope.add(stop);
  return {stop,destroy:scope.dispose};
}
