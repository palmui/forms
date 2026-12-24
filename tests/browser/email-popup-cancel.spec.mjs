import {test,expect} from './coverage-fixture.mjs';

for(const mode of ['document','open','closed'])for(const action of ['pointer','keyboard'])for(const canceled of [false,true]){
 test('themed Email respects selection ownership '+mode+'/'+action+'/'+canceled,async({page})=>{
  await page.goto('/tests/browser/fixture.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');
  await page.evaluate(async({mode,action,canceled})=>{
   const {mountEmailInput}=await import('/dist/index.js');
   const outer=document.createElement('div');outer.style.cssText='position:fixed;top:24px;left:24px;width:320px;z-index:100;background:white';document.body.append(outer);
   const tree=mode==='document'?outer:outer.attachShadow({mode});
   if(mode!=='document')for(const style of document.head.querySelectorAll('style'))tree.append(style.cloneNode(true));
   const form=document.createElement('form'),anchor=document.createElement('div'),input=document.createElement('input'),submit=document.createElement('button');
   input.type='email';input.name='address';input.className='palm-ui-input';input.style.cssText='width:280px;min-height:32px';submit.type='submit';submit.textContent='Submit';anchor.append(input);form.append(anchor,submit);tree.append(form);
   const changes=[],actions=[],submissions=[];
   form.addEventListener('submit',e=>{e.preventDefault();submissions.push(new FormData(form).get('address'));});
   const list=()=>tree.querySelector('[role=listbox]');
   const row=()=>list()?.querySelectorAll('[role=option]')[1];
   const eventType=action==='pointer'?'click':'keydown';
   tree.addEventListener(eventType,event=>{
    const relevant=action==='pointer'?row()&&event.composedPath().includes(row()):event.target===input&&event.key==='Enter';
    if(!relevant)return;
    if(canceled)event.preventDefault();
    actions.push({trusted:event.isTrusted,canceled:event.defaultPrevented});
   },true);
   const binding=mountEmailInput({input,domains:['gmail.example','gmx.example'],suggestionPopup:{anchor},onChange:s=>changes.push(s.value)});
   input.focus();
   window.emailCancel={outer,tree,form,input,binding,changes,actions,submissions,row,list};
  },{mode,action,canceled});
  const read=()=>page.evaluate(()=>{
   const {input,binding,form,changes,actions,submissions,list}=window.emailCancel;
   const node=list(),panel=node?.parentElement;
   return {model:binding.getSnapshot().value,visible:input.value,payload:new FormData(form).get('address'),open:input.getAttribute('aria-expanded')==='true'&&!!panel?.matches(':popover-open'),association:!!node&&input.getAttribute('aria-controls')===node.id,focused:input.matches(':focus'),choices:node?[...node.querySelectorAll('[role=option]')].map(e=>e.textContent):[],changes:[...changes],actions:[...actions],submissions:[...submissions]};
  });
  try{
   await page.keyboard.type('pat@g');
   const before=await read(),choices=['pat@gmail.example','pat@gmx.example'];
   expect(before).toMatchObject({model:'pat@g',visible:'pat@g',payload:'pat@g',open:true,association:true,focused:true,choices,actions:[],submissions:[]});
   if(action==='pointer'){
    const point=await page.evaluate(async()=>{
     await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
     const row=window.emailCancel.row(),rect=row.getBoundingClientRect(),x=rect.x+rect.width/2,y=rect.y+rect.height/2;
     if(!row.contains(row.getRootNode().elementFromPoint(x,y)))throw Error('Trusted pointer misses suggestion');
     return {x,y};
    });
    await page.mouse.click(point.x,point.y);
   }else{
    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(()=>window.emailCancel.row().getAttribute('aria-selected'))).toBe('true');
    await page.keyboard.press('Enter');
   }
   const expectedAction=[{trusted:true,canceled}];
   if(canceled)expect(await read()).toEqual({...before,actions:expectedAction});
   else expect(await read()).toEqual({model:choices[1],visible:choices[1],payload:choices[1],open:false,association:false,focused:true,choices:[],changes:[...before.changes,choices[1]],actions:expectedAction,submissions:[]});
  }finally{await page.evaluate(()=>{window.emailCancel.binding.destroy();window.emailCancel.outer.remove();delete window.emailCancel;});}
 });
}
