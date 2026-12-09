import {test,expect} from './coverage-fixture.mjs';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/number-field.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('decimal steps, keyboard, bounds, wheel and external form reset',async({page})=>{
 const input=page.getByRole('spinbutton',{name:'Amount'});await input.focus();await input.press('ArrowUp');await expect(input).toHaveValue('0.3');
 await input.press('PageUp');await expect(input).toHaveValue('2.3');await input.press('Home');await expect(input).toHaveValue('0');
 await input.press('End');await expect(input).toHaveValue('10');await expect(input).toHaveAttribute('aria-valuemax','10');
 await input.hover();await page.mouse.wheel(0,-100);await expect(input).toHaveValue('0');
 await input.fill('broken');expect(await input.evaluate(el=>el.validity.valid)).toBe(false);await input.press('Enter');await expect(input).toHaveValue('0');
 await input.fill('11');await input.press('Enter');await expect(input).toHaveValue('10');
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('amount'))).toBe('10');
 expect(await page.evaluate(()=>window.api.submissions)).toEqual(['0','10']);
 await page.getByRole('button',{name:'Reset'}).click();await expect.poll(()=>page.evaluate(()=>window.api.field.value)).toBe(0.1);await expect(input).toHaveValue('0.1');
});
test('layout changes preserve input identity; holding repeats and releasing stops',async({page})=>{
 const input=page.getByRole('spinbutton',{name:'Amount'});await input.focus();await expect(input).toBeFocused();
 const original=await input.elementHandle();
 try{
  await page.evaluate(()=>window.api.field.update({steppers:'split'}));await expect(input).toBeFocused();
  expect(await input.evaluate((node,initial)=>node===initial,original)).toBe(true);
 }finally{await original.dispose();}
 const plus=page.getByRole('button',{name:'Увеличить значение'});await page.clock.install();await plus.hover();
 const read=()=>page.evaluate(()=>({value:window.api.field.value,events:window.api.events.slice()}));
 expect(await read()).toEqual({value:0.1,events:[]});
 await page.mouse.down();
 expect(await read()).toEqual({value:0.3,events:[0.3]});
 await page.clock.runFor(450);
 const repeated=await read();
 expect(repeated.events.length).toBeGreaterThanOrEqual(2);
 expect(repeated.events).toEqual(Array.from({length:repeated.events.length},(_,index)=>(3+index*2)/10));
 expect(repeated.value).toBe(repeated.events.at(-1));
 await page.mouse.up();
 expect(await read()).toEqual(repeated);
 await page.clock.runFor(1000);
 expect(await read()).toEqual(repeated);
 await page.evaluate(()=>window.api.field.update({readonly:true}));await expect(plus).toBeDisabled();await expect(input).toHaveAttribute('readonly','');
 const before=await page.evaluate(()=>window.api.events.length);await page.evaluate(()=>window.api.field.update({value:3}));await expect(input).toHaveValue('3');expect(await page.evaluate(()=>window.api.events.length)).toBe(before);
 await page.evaluate(()=>{window.api.field.destroy();window.api.field.destroy();});await expect(input).toHaveCount(0);await expect(page.locator('#keep')).toHaveText('Keep');
});

test('throwing repeat callbacks release captured pointer and window listeners',async({page})=>{
 await page.clock.install();
 const baseline=await page.evaluate(async()=>{
   const {bindPressRepeat}=await import('/dist/index.js');
   const button=document.createElement('button');button.textContent='Repeat test';document.body.append(button);
   let calls=0;
   window.repeatTest={button,binding:bindPressRepeat(button,{disabled:()=>false,repeat:()=>true,step(){calls++;if(calls===2)throw Error('repeat failure');}}),calls:()=>calls};
   const added=[],removed=[],types=['pointerup','pointercancel','pointermove','blur','visibilitychange'];
   const instrument=target=>{
     const add=target.addEventListener,remove=target.removeEventListener;
     const capture=options=>typeof options==='boolean'?options:Boolean(options?.capture);
     target.addEventListener=function(type,listener,options){if(types.includes(type))added.push({target,type,listener,capture:capture(options)});return add.call(this,type,listener,options);};
     target.removeEventListener=function(type,listener,options){if(types.includes(type))removed.push({target,type,listener,capture:capture(options)});return remove.call(this,type,listener,options);};
     return ()=>{target.addEventListener=add;target.removeEventListener=remove;};
   };
   const restoreWindow=instrument(window),restoreDocument=instrument(document);
   let pointerId;
   button.addEventListener('pointerdown',event=>{pointerId=event.pointerId;},{once:true});
   window.repeatResources=()=>({
     added:added.map(record=>record.type).sort(),
     removed:removed.map(record=>record.type).sort(),
     matched:added.every(record=>removed.some(other=>other.target===record.target&&other.type===record.type&&other.listener===record.listener&&other.capture===record.capture)),
     captured:pointerId!==undefined&&button.hasPointerCapture(pointerId)
   });
   window.restoreRepeatListeners=()=>{restoreWindow();restoreDocument();};
   return calls;
 });
 expect(baseline).toBe(0);
 try{
   const button=page.getByRole('button',{name:'Repeat test'});await button.hover();await page.mouse.down();
   const types=['blur','pointercancel','pointermove','pointerup','visibilitychange'];
   expect(await page.evaluate(()=>window.repeatResources())).toEqual({added:types,removed:[],matched:false,captured:true});
   await expect(page.clock.runFor(450)).rejects.toThrow('repeat failure');
   expect(await page.evaluate(()=>window.repeatTest.calls())).toBe(2);
   expect(await page.evaluate(()=>window.repeatResources())).toEqual({added:types,removed:types,matched:true,captured:false});
   await page.clock.runFor(1000);
   expect(await page.evaluate(()=>window.repeatTest.calls())).toBe(2);
   await page.mouse.up();
 }finally{await page.evaluate(()=>{window.restoreRepeatListeners();window.repeatTest.binding.destroy();window.repeatTest.button.remove();});}
});

test('number field keeps a newer value or draft across native reset',async({page})=>{
 const result=await page.evaluate(async()=>{
   const {field}=window.api,form=document.querySelector('#form'),tick=()=>new Promise(resolve=>setTimeout(resolve,30));
   const read=()=>[field.value,field.input.value,new FormData(form).get('amount')];
   field.update({value:2});
   form.reset();field.update({value:3});
   await tick();const afterUpdate=read();
   form.addEventListener('reset',()=>field.update({value:4}),{once:true});
   form.reset();await tick();const duringReset=read();
   form.reset();field.update({value:4});await tick();const sameValue=read();
   form.reset();field.input.value='broken';field.input.dispatchEvent(new InputEvent('input',{bubbles:true}));
   await tick();const draft=read();
   const invalid=!field.input.validity.valid;
   form.reset();await tick();const reset=read();
   return {afterUpdate,duringReset,sameValue,draft,invalid,reset};
 });
 expect(result).toEqual({afterUpdate:[3,'3','3'],duringReset:[4,'4','4'],sameValue:[4,'4','4'],draft:[4,'broken','broken'],invalid:true,reset:[0.1,'0.1','0.1']});
});
