import {test,expect} from './coverage-fixture.mjs';

for(const scenario of ['open','closed','same-root','direct-open','direct-closed','stationary']){
 test('live currency follows the reset owner: '+scenario,async({page})=>{
  await page.goto('/tests/browser/fixture.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');
  await page.evaluate(async scenario=>{
   const {mountCurrencyInput}=await import('/dist/index.js');
   const original=document.createElement('form'),next=document.createElement('form'),wrapper=document.createElement('div'),input=document.createElement('input'),hidden=document.createElement('input'),reset=document.createElement('button'),submit=document.createElement('button'),host=document.createElement('div');
   hidden.type='hidden';hidden.name='amount';reset.type='reset';reset.textContent='Reset moved form';submit.type='submit';submit.textContent='Submit';wrapper.append(input,hidden);original.append(wrapper);next.append(reset,submit);document.body.append(original,host);host.style.cssText='position:fixed;top:24px;left:24px;z-index:100;background:white';
   const shadow=scenario.endsWith('open')?'open':scenario.endsWith('closed')?'closed':null;
   (shadow?host.attachShadow({mode:shadow}):host).append(next);
   if(scenario.startsWith('direct-')||scenario==='stationary')next.prepend(wrapper);
   const changes=[],submissions=[],resets=[];
   next.addEventListener('reset',e=>resets.push(e.isTrusted));
   next.addEventListener('submit',e=>{e.preventDefault();submissions.push(new FormData(next).get('amount'));});
   const binding=mountCurrencyInput({input,hidden,value:1,step:1,precision:2,locale:'en-US',currency:'USD',onChange:v=>changes.push(v)});
   const baseline=input.value;input.focus();
   window.rootReset={original,next,wrapper,input,hidden,reset,submit,host,binding,changes,submissions,resets,baseline};
  },scenario);
  await page.keyboard.press('ArrowUp');
  await page.evaluate(()=>{const f=window.rootReset;f.input.blur();f.edited=f.input.value;if(f.wrapper.parentNode!==f.next)f.next.prepend(f.wrapper);});
  const read=()=>page.evaluate(()=>{
   const {original,next,input,hidden,binding,changes,submissions,resets,baseline,edited}=window.rootReset;
   return {owner:input.form===next&&hidden.form===next,old:new FormData(original).get('amount'),value:binding.getSnapshot().value,visible:input.value===baseline?'baseline':input.value===edited?'edited':input.value,payload:new FormData(next).get('amount'),changes,submissions,resets};
  });
  const clickReset=async()=>{const p=await page.evaluate(()=>{const r=window.rootReset.reset.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};});await page.mouse.click(p.x,p.y);};
  try{
   const edited={owner:true,old:null,value:2,visible:'edited',payload:'2',changes:[2],submissions:[],resets:[]};
   expect(await read()).toEqual(edited);
   await page.evaluate(()=>window.rootReset.original.reset());
   await page.evaluate(()=>new Promise(r=>setTimeout(r,25)));
   expect(await read()).toEqual(edited);
   await page.evaluate(()=>window.rootReset.next.addEventListener('reset',e=>e.preventDefault(),{once:true}));
   await clickReset();
   await page.evaluate(()=>new Promise(r=>setTimeout(r,25)));
   expect(await read()).toEqual({...edited,resets:[true]});
   await clickReset();
   const baseline={...edited,value:1,visible:'baseline',payload:'1',changes:[2,1],resets:[true,true]};
   await expect.poll(read).toEqual(baseline);
   await page.evaluate(()=>window.rootReset.submit.click());
   expect(await read()).toEqual({...baseline,submissions:['1']});
   await page.evaluate(()=>{window.rootReset.next.reset();window.rootReset.binding.setValue(2);});
   await expect.poll(read).toEqual({...edited,changes:[2,1],resets:[true,true,true],submissions:['1']});
  }finally{await page.evaluate(()=>{const f=window.rootReset;f.binding.destroy();f.original.remove();f.host.remove();delete window.rootReset;});}
 });
}

for(const mode of ['open','closed']){
 test('password masks after synchronous same-owner reset in a '+mode+' shadow root',async({page})=>{
  await page.goto('/tests/browser/fixture.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');
  await page.evaluate(async mode=>{
   const {mountPasswordInput}=await import('/dist/index.js');
   const form=document.createElement('form'),input=document.createElement('input'),toggle=document.createElement('button'),host=document.createElement('div');
   input.type='password';input.name='password';toggle.type='button';form.append(input,toggle);document.body.append(form,host);
   const binding=mountPasswordInput({input,toggle,strength:false});binding.setValue('fixture-only');binding.setVisible(true);
   const root=host.attachShadow({mode});root.append(form);
   if(input.form!==form||input.type!=='text'||toggle.getAttribute('aria-pressed')!=='true')throw Error('Invalid relocation fixture');
   form.reset();
   window.passwordReset={form,input,toggle,host,binding};
  },mode);
  try{
   await expect.poll(()=>page.evaluate(()=>{const {form,input,toggle}=window.passwordReset;return {type:input.type,value:input.value,pressed:toggle.getAttribute('aria-pressed'),owner:input.form===form,payload:new FormData(form).get('password')};})).toEqual({type:'password',value:'',pressed:'false',owner:true,payload:''});
  }finally{await page.evaluate(()=>{window.passwordReset.binding.destroy();window.passwordReset.host.remove();delete window.passwordReset;});}
 });
}
