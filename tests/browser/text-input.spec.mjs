import {test,expect} from './coverage-fixture.mjs';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/text-input.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('masked input submits raw values, validates incomplete data and resets',async({page})=>{
 const input=page.getByRole('textbox',{name:'Code',exact:true});await expect(input).toHaveValue('1234');
 expect(await input.evaluate(el=>el.validity.valid)).toBe(false);
 await input.focus();await input.fill('5678 9012');await expect(input).toHaveValue('5678 9012');
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('code'))).toBe('56789012');
 expect(await input.evaluate(el=>el.validity.valid)).toBe(true);
 await page.getByRole('button',{name:'Reset'}).click();await expect.poll(()=>page.evaluate(()=>window.api.input.value)).toBe('1234');await expect(input).toHaveValue('1234');
});
test('input group retains editor and segments through external presentation changes',async({page})=>{
 const input=page.getByRole('textbox',{name:'Website',exact:true}),clear=page.getByRole('button',{name:'Clear'});
 await input.focus();await input.fill('example.org');await expect(input).toBeFocused();await expect(clear).toBeVisible();
 const original=await input.elementHandle(),originalClear=await clear.elementHandle();
 try{
  await page.evaluate(()=>window.api.group.update({showDividers:false,error:'Invalid',appearance:'subtle'}));
  await expect(input).toHaveValue('example.org');await expect(input).toBeFocused();await expect(input).toHaveAttribute('aria-invalid','true');
  expect(await input.evaluate((node,initial)=>node===initial,original)).toBe(true);
  expect(await clear.evaluate((node,initial)=>node===initial,originalClear)).toBe(true);
  expect(await page.evaluate(()=>({start:window.api.group.start.firstChild===window.api.start,end:window.api.group.end.firstChild===window.api.end}))).toEqual({start:true,end:true});
  await expect(page.locator('.palm-ui-input-group--composed')).toHaveAttribute('data-hide-dividers','true');
  await clear.click();await expect(input).toHaveValue('');await expect(input).toBeFocused();
  expect(await page.evaluate(()=>window.api.group.value)).toBe('');
  await page.evaluate(()=>{window.api.group.destroy();window.api.group.destroy();window.api.input.destroy();window.api.input.destroy();});
  await expect(page.locator('.palm-ui-field')).toHaveCount(0);await expect(page.locator('#keep')).toHaveText('Keep');
  expect(await original.evaluate(node=>node.isConnected)).toBe(false);
  expect(await originalClear.evaluate(node=>node.isConnected)).toBe(false);
 }finally{await original.dispose();await originalClear.dispose();}
});

test('native text reset cannot overwrite a newer masked value or plain edit',async({page})=>{
 const result=await page.evaluate(async()=>{
   const {input,group,events}=window.api,form=document.querySelector('#form');
   const tick=()=>new Promise(resolve=>setTimeout(resolve,30));
   const read=()=>({value:input.value,text:input.input.value,serialized:new FormData(form).get('code')});
   input.update({value:'56789012'});
   form.reset();input.update({value:'87654321'});
   await tick();const afterUpdate=read();
   form.addEventListener('reset',()=>input.update({value:'11223344'}),{once:true});
   form.reset();await tick();const duringReset=read();
   form.reset();input.update({value:'11223344'});
   await tick();const sameValue=read();
   form.reset();group.input.value='new.example';
   group.input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:'new.example'}));
   await tick();const afterEdit={value:group.value,text:group.input.value,serialized:new FormData(form).get('website')};
   input.update({value:'99887766'});
   form.addEventListener('reset',e=>e.preventDefault(),{once:true});
   form.reset();await tick();const canceled=read();
   form.reset();await tick();const reset=read();
   return {afterUpdate,duringReset,sameValue,afterEdit,canceled,reset};
 });
 expect(result).toEqual({
   afterUpdate:{value:'87654321',text:'8765 4321',serialized:'87654321'},
   duringReset:{value:'11223344',text:'1122 3344',serialized:'11223344'},
   sameValue:{value:'11223344',text:'1122 3344',serialized:'11223344'},
   afterEdit:{value:'new.example',text:'new.example',serialized:'new.example'},
   canceled:{value:'99887766',text:'9988 7766',serialized:'99887766'},
   reset:{value:'1234',text:'1234',serialized:'1234'},
 });
});
