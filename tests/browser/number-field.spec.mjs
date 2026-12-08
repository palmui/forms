import {test,expect} from '@playwright/test';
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
 const input=page.getByRole('spinbutton',{name:'Amount'});await input.focus();await input.evaluate(el=>el.dataset.identity='stable');
 await page.evaluate(()=>window.api.field.update({steppers:'split'}));await expect(input).toBeFocused();await expect(input).toHaveAttribute('data-identity','stable');
 const plus=page.getByRole('button',{name:'Увеличить значение'});await page.clock.install();await plus.hover();await page.mouse.down();await page.clock.runFor(450);await page.mouse.up();
 const value=await page.evaluate(()=>window.api.field.value);expect(value).toBeGreaterThan(0.3);
 await page.clock.runFor(1000);expect(await page.evaluate(()=>window.api.field.value)).toBe(value);
 await page.evaluate(()=>window.api.field.update({readonly:true}));await expect(plus).toBeDisabled();await expect(input).toHaveAttribute('readonly','');
 const before=await page.evaluate(()=>window.api.events.length);await page.evaluate(()=>window.api.field.update({value:3}));await expect(input).toHaveValue('3');expect(await page.evaluate(()=>window.api.events.length)).toBe(before);
 await page.evaluate(()=>{window.api.field.destroy();window.api.field.destroy();});await expect(input).toHaveCount(0);await expect(page.locator('#keep')).toHaveText('Keep');
});

test('throwing repeat callbacks release captured pointer and window listeners',async({page})=>{
 await page.clock.install();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 const baseline=await page.evaluate(async()=>{
   const {bindPressRepeat}=await import('/dist/index.js');
   const button=document.createElement('button');button.textContent='Repeat test';document.body.append(button);
   let calls=0;
   window.repeatTest={button,binding:bindPressRepeat(button,{disabled:()=>false,repeat:()=>true,step(){calls++;if(calls===2)throw Error('repeat failure');}}),calls:()=>calls};
   const original=window.removeEventListener,removed=[];
   window.removeEventListener=function(type,...args){if(['pointerup','pointercancel','pointermove','blur'].includes(type))removed.push(type);return original.call(this,type,...args);};
   window.repeatRemoved=removed;
   window.restoreRepeatListeners=()=>{window.removeEventListener=original;};
   return calls;
 });
 expect(baseline).toBe(0);
 try{
   const button=page.getByRole('button',{name:'Repeat test'});await button.hover();await page.mouse.down();
   await page.clock.runFor(450);
   expect(await page.evaluate(()=>window.repeatTest.calls())).toBe(2);
   expect(await page.evaluate(()=>[...window.repeatRemoved].sort())).toEqual(['blur','pointercancel','pointermove','pointerup']);
   await page.clock.runFor(1000);
   expect(await page.evaluate(()=>window.repeatTest.calls())).toBe(2);
   expect(errors).toContain('repeat failure');
   await page.mouse.up();
 }finally{await page.evaluate(()=>{window.restoreRepeatListeners();window.repeatTest.binding.destroy();window.repeatTest.button.remove();});}
});
