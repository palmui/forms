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

test('masked group immediately restores incomplete-value validation after re-enable',async({page})=>{
 const results=await page.evaluate(async()=>{
  const {mountTextInput,mountInputField,mountInputGroup}=await import('/dist/index.js');
  const results=[];
  for(const [kind,mount] of [['text',mountTextInput],['field',mountInputField],['group',mountInputGroup]])for(const baseline of ['1234','12345678'])for(const resetWhileDisabled of [false,true]){
   const form=document.createElement('form'),host=document.createElement('div'),submit=document.createElement('button'),reset=document.createElement('button'),other=document.createElement('input');
   submit.type='submit';reset.type='reset';other.name='other';other.defaultValue='control';form.append(host,other,submit,reset);document.body.append(form);
   const changes=[],submitted=[];
   form.addEventListener('submit',event=>{event.preventDefault();submitted.push(Object.fromEntries(new FormData(form)));});
   const binding=mount(host,{label:'Code',name:'code',value:baseline,mask:'0000 0000',unmask:true,required:true,onChange:value=>changes.push(value)});
   const capture=()=>{
    const previous=submitted.length;
    const valid=form.checkValidity(),customError=binding.input.validity.customError,disabled=binding.input.matches(':disabled'),value=new FormData(form).get('code');
    submit.click();
    return {valid,customError,disabled,value,submitted:submitted.length===previous?null:submitted.at(-1)};
   };
   try{
    const initial=capture();
    if(resetWhileDisabled)binding.update({value:'98765432'});
    binding.update({disabled:true});
    if(resetWhileDisabled){reset.click();await new Promise(resolve=>setTimeout(resolve,30));}
    const disabled=capture();
    binding.update({disabled:false});
    const enabled=capture();
    results.push({kind,baseline,resetWhileDisabled,initial,disabled,enabled,changes});
   }finally{binding.destroy();form.remove();}
  }
  return results;
 });
 expect(results).toHaveLength(12);
 for(const {kind,baseline,resetWhileDisabled,initial,disabled,enabled,changes} of results){
  const valid=baseline.length===8;
  const expected={valid,customError:!valid,disabled:false,value:baseline,submitted:valid?{code:baseline,other:'control'}:null};
  expect(initial,`${kind}/${baseline}/initial`).toEqual(expected);
  expect(disabled).toEqual({valid:true,customError:false,disabled:true,value:null,submitted:{other:'control'}});
  expect(enabled,`${kind}/${baseline}/reset=${resetWhileDisabled}`).toEqual(expected);
  expect(changes).toEqual(resetWhileDisabled?[baseline]:[]);
 }
});
