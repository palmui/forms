import {test,expect} from './coverage-fixture.mjs';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/otp-field.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('OTP status, masked presentation, roving focus and form values',async({page})=>{
 const group=page.getByRole('group',{name:'Code'}),inputs=group.locator('input.palm-ui-otp-input__native');
 await expect(inputs).toHaveCount(4);await expect(inputs.nth(0)).toHaveAttribute('tabindex','0');await expect(inputs.nth(1)).toHaveAttribute('tabindex','-1');
 await inputs.nth(0).fill('１２٣۴');await expect(inputs.nth(3)).toBeFocused();
 expect(await page.evaluate(()=>window.api.complete)).toEqual(['1234']);
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('code'))).toBe('1234');
 await page.evaluate(()=>window.api.field.update({status:'success',mask:true}));
 await expect(group).toHaveAttribute('data-status','success');await expect(group.locator('.palm-ui-otp-input__ring')).toHaveCount(4);
 await expect(group.locator('.palm-ui-otp-input__digit')).toHaveText(['•','•','•','•']);
 await expect(inputs.nth(3)).toBeFocused();await expect(inputs.nth(3)).toHaveAttribute('type','password');
 await page.evaluate(()=>window.api.field.update({status:'error'}));
 await expect(inputs.nth(0)).toHaveAttribute('aria-invalid','true');
 await expect(group.getByRole('status')).toHaveText('Проверьте код подтверждения.');
});
test('length changes preserve focus, original reset baseline and silent external values',async({page})=>{
 const group=page.getByRole('group',{name:'Code'}),inputs=group.locator('input.palm-ui-otp-input__native');
 await inputs.nth(2).focus();
 await page.evaluate(()=>window.api.field.update({length:6,value:'12345'}));
 await expect(inputs).toHaveCount(6);await expect(inputs.nth(2)).toBeFocused();
 expect(await page.evaluate(()=>window.api.events)).toEqual([]);
 await page.getByRole('button',{name:'Reset'}).click();await expect.poll(()=>page.evaluate(()=>window.api.field.value)).toBe('1');
 await expect(inputs.nth(0)).toHaveValue('1');await expect(inputs.nth(1)).toHaveValue('');
 await page.evaluate(()=>window.api.field.update({disabled:true}));await expect(inputs.nth(0)).toBeDisabled();
 await page.evaluate(()=>{window.api.field.destroy();window.api.field.destroy()});await expect(group).toHaveCount(0);await expect(page.locator('#keep')).toHaveText('Keep');
});


test('a synchronous completion callback can replace the OTP without locking the last slot',async({page})=>{
 const inputs=page.locator('.palm-ui-otp-input__native');
 await page.evaluate(()=>{
   window.api.field.update({value:''});
   window.api.onCompletion(value=>{if(value==='1234')window.api.field.update({value:'123'})});
 });
 await inputs.first().click();await page.keyboard.type('1234');
 await expect(inputs.last()).toHaveValue('');
 await expect(inputs.last()).toBeFocused();
 await page.keyboard.type('5');
 await expect.poll(()=>page.evaluate(()=>window.api.field.value)).toBe('1235');
 expect(await page.evaluate(()=>window.api.complete)).toEqual(['1234','1235']);
});


test('compositionend followed by Firefox final input commits and advances only once',async({page})=>{
 const inputs=page.locator('.palm-ui-otp-input__native');
 await inputs.first().focus();
 await inputs.first().evaluate(el=>{
   el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
   el.value='１２٣۴';
   el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'１２٣۴'}));
   el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertCompositionText',data:'１２٣۴',isComposing:false}));
 });
 await expect(inputs.last()).toBeFocused();
 expect(await inputs.evaluateAll(nodes=>nodes.map(el=>el.value).join(''))).toBe('1234');
 expect(await page.evaluate(()=>window.api.events)).toEqual(['1234']);
 expect(await page.evaluate(()=>window.api.complete)).toEqual(['1234']);
 await inputs.first().evaluate(el=>{
   const event=new ClipboardEvent('paste',{bubbles:true,cancelable:true});
   Object.defineProperty(event,'clipboardData',{value:{getData:()=>''}});
   el.dispatchEvent(event);
 });
 expect(await page.evaluate(()=>window.api.field.value)).toBe('1234');
});

test('native OTP reset preserves newer writes and edits, including same-value updates',async({page})=>{
 const result=await page.evaluate(async()=>{
   const {field,events,complete}=window.api,form=document.querySelector('#form');
   const tick=()=>new Promise(resolve=>setTimeout(resolve,30));
   const read=()=>({value:field.value,slots:field.inputs.map(el=>el.value).join(''),serialized:new FormData(form).get('code')});
   field.update({value:'2345'});
   form.reset();field.update({value:'6789'});
   await tick();const afterUpdate=read();
   form.addEventListener('reset',()=>field.update({value:'9876'}),{once:true});
   form.reset();await tick();const duringReset=read();
   form.reset();field.update({value:'9876'});
   await tick();const sameValue=read();
   form.reset();
   const first=field.inputs[0];first.value='１２٣۴';
   first.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:'１２٣۴'}));
   await tick();const afterEdit=read();
   form.addEventListener('reset',e=>e.preventDefault(),{once:true});
   form.reset();await tick();const canceled=read();
   form.reset();await tick();const reset=read();
   return {afterUpdate,duringReset,sameValue,afterEdit,canceled,reset,events,complete};
 });
 expect(result).toEqual({
   afterUpdate:{value:'6789',slots:'6789',serialized:'6789'},
   duringReset:{value:'9876',slots:'9876',serialized:'9876'},
   sameValue:{value:'9876',slots:'9876',serialized:'9876'},
   afterEdit:{value:'1234',slots:'1234',serialized:'1234'},
   canceled:{value:'1234',slots:'1234',serialized:'1234'},
   reset:{value:'1',slots:'1',serialized:'1'},
   events:['1234','1'],complete:['1234'],
 });
});

test('every OTP slot resolves the current hint or error in its own root',async({page})=>{
 const results=await page.evaluate(async()=>{
  const {mountOtpField}=await import('/dist/index.js');
  const results=[];
  for(const mode of ['document','open','closed']){
   const outer=document.createElement('div');document.body.append(outer);
   const tree=mode==='document'?outer:outer.attachShadow({mode}),host=document.createElement('div'),keep=document.createElement('span');
   keep.textContent='keep';host.append(keep);tree.append(host);
   const field=mountOtpField(host,{id:'description-fixture-'+mode,label:'Code',length:4,hint:'Enter four digits'});
   const read=()=>field.inputs.map(input=>{
    const ref=input.getAttribute('aria-describedby'),root=input.getRootNode(),target=ref?root.getElementById(ref):null;
    return {ref:ref!==null,unique:ref?[...root.querySelectorAll('[id]')].filter(el=>el.id===ref).length:0,own:target?field.element.contains(target):false,text:target?.textContent??null,live:target?.getAttribute('aria-live')??null,invalid:input.getAttribute('aria-invalid')};
   });
   try{
    const hint=read();
    field.update({error:'Incorrect code'});const error=read();
    field.update({error:undefined});const restored=read();
    field.update({hint:undefined});const cleared=read();
    field.destroy();results.push({mode,hint,error,restored,cleared,destroyed:!field.element.isConnected&&host.children.length===1&&host.firstChild===keep});
   }finally{field.destroy();outer.remove();}
  }
  return results;
 });
 expect(results).toHaveLength(3);
 for(const {mode,hint,error,restored,cleared,destroyed} of results){
  const hintSlot={ref:true,unique:1,own:true,text:'Enter four digits',live:null,invalid:null};
  expect(hint,mode).toEqual(Array(4).fill(hintSlot));
  expect(error).toEqual(Array(4).fill({ref:true,unique:1,own:true,text:'Incorrect code',live:'polite',invalid:'true'}));
  expect(restored).toEqual(Array(4).fill(hintSlot));
  expect(cleared).toEqual(Array(4).fill({ref:false,unique:0,own:false,text:null,live:null,invalid:null}));
  expect(destroyed).toBe(true);
 }
});
