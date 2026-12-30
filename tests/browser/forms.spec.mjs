import {test,expect} from './coverage-fixture.mjs';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/fixture.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});

test('text-mode currency keeps arrow keys and explicit stepping independent',async({page})=>{
 await page.evaluate(async()=>{
  const {mountCurrencyInput}=await import('/dist/index.js');
  const form=document.createElement('form');
  form.innerHTML='<label>Optional amount <input></label><input type="hidden" name="amount">';
  document.body.append(form);
  const [input,hidden]=form.querySelectorAll('input');
  const changes=[];
  const binding=mountCurrencyInput({input,hidden,locale:'en-US',currency:'USD',value:-1.25,step:.25,keyboardStepping:false,onChange:value=>changes.push(value)});
  window.textCurrency={binding,form,changes};
 });
 const input=page.getByRole('textbox',{name:'Optional amount',exact:true});
 await input.press('ArrowUp');
 await input.press('PageDown');
 await expect(input).not.toHaveAttribute('aria-valuenow');
 expect(await page.evaluate(()=>new FormData(window.textCurrency.form).get('amount'))).toBe('-1.25');
 expect(await page.evaluate(()=>window.textCurrency.changes)).toEqual([]);
 expect(await page.evaluate(()=>window.textCurrency.binding.step(1))).toBe(true);
 expect(await page.evaluate(()=>new FormData(window.textCurrency.form).get('amount'))).toBe('-1');
 expect(await page.evaluate(()=>window.textCurrency.changes)).toEqual([-1]);
});
// Synthetic events are not OS clipboard operations. Firefox ignores the
// constructor's DataTransfer; make the intended fixture data observable.
async function dispatchTextPaste(locator,text){
 return locator.evaluate((el,text)=>{
  const data=new DataTransfer();data.setData('text/plain',text);
  const event=new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true});
  if(event.clipboardData?.getData('text/plain')!==text)Object.defineProperty(event,'clipboardData',{value:data});
  if(event.clipboardData.getData('text/plain')!==text)throw Error('Paste fixture lost its data');
  return !el.dispatchEvent(event);
 },text);
}

test('native OTP handles Unicode input, paste, form validation, reset and teardown',async({page})=>{
 const first=page.getByRole('textbox',{name:'Code 1'}),second=page.getByRole('textbox',{name:'Code 2'});
 const state=()=>page.evaluate(()=>window.otp.getSnapshot());
 // Check this field, not the whole form (which also contains an empty required phone).
 expect(await first.evaluate(el=>el.checkValidity())).toBe(false);
 await first.fill('１２٣۴');await expect(page.locator('#code')).toHaveValue('1234');
 expect(await state()).toEqual({value:'1234',slots:['1','2','3','4'],complete:true,valid:true});
 expect(await first.evaluate(el=>el.checkValidity())).toBe(true);
 expect(await page.evaluate(()=>window.completed)).toEqual(['1234']);
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('code'))).toBe('1234');
 await second.focus();await page.keyboard.press('Backspace');await expect(page.locator('#code')).toHaveValue('134');
 expect(await state()).toEqual({value:'134',slots:['1','','3','4'],complete:false,valid:false});
 expect(await first.evaluate(el=>el.validity.customError)).toBe(true);
 const canceled=await dispatchTextPaste(second,'５');
 expect(canceled).toBe(true);
 await expect(page.locator('#code')).toHaveValue('1534');
 expect(await state()).toEqual({value:'1534',slots:['1','5','3','4'],complete:true,valid:true});
 expect(await first.evaluate(el=>el.checkValidity())).toBe(true);
 expect(await page.evaluate(()=>window.completed)).toEqual(['1234','1534']);
 await page.getByRole('button',{name:'Reset'}).click();await expect(first).toHaveValue('');
 await expect(page.locator('#code')).toHaveValue('');
 expect(await state()).toEqual({value:'',slots:['','','',''],complete:false,valid:false});
 await page.evaluate(()=>{window.otp.destroy();window.otp.destroy();});
 await expect(first).toHaveAttribute('maxlength','1');
 expect(await first.evaluate(el=>el.validity.customError)).toBe(false);
 await first.fill('7');await expect(page.locator('#code')).toHaveValue('');
 expect(await state()).toEqual({value:'',slots:['','','',''],complete:false,valid:false});
});
test('mixed disabled OTP slots exclude the whole code from native submission',async({page})=>{
 const results=await page.evaluate(async()=>{
  const results=[];
  for(const mode of ['document','open','closed'])for(const kind of ['first','middle','last','all','fieldset-legend'])for(const baseline of ['1','123']){
   const host=document.createElement('div');document.body.append(host);
   const root=mode==='document'?host:host.attachShadow({mode});
   const form=document.createElement('form'),fieldset=document.createElement('fieldset'),legend=document.createElement('legend');
   const slots=Array.from({length:3},()=>document.createElement('input'));
   const hidden=document.createElement('input'),unrelated=document.createElement('input');
   const submit=document.createElement('button'),reset=document.createElement('button');
   hidden.type='hidden';hidden.name='code';unrelated.name='other';unrelated.defaultValue='original';
   submit.type='submit';reset.type='reset';submit.textContent='Submit';reset.textContent='Reset';
   fieldset.append(legend,...slots);if(kind==='fieldset-legend')legend.append(slots[0]);
   form.append(fieldset,hidden,unrelated,submit,reset);root.append(form);
   const setDisabled=value=>{
    if(kind==='fieldset-legend')fieldset.disabled=value;
    else if(kind==='all')slots.forEach(slot=>slot.disabled=value);
    else slots[['first','middle','last'].indexOf(kind)].disabled=value;
   };
   const submitted=[];
   form.addEventListener('submit',event=>{event.preventDefault();submitted.push(Object.fromEntries(new FormData(form)));});
   setDisabled(true);
   const changes=[],completed=[];
   const binding=window.mountOtpInput({inputs:slots,hidden,value:baseline,required:true,onChange:value=>changes.push(value),onComplete:value=>completed.push(value)});
   const capture=()=>{
    const {value,complete,valid}=binding.getSnapshot(),data=Object.fromEntries(new FormData(form));
    const previous=submitted.length;submit.click();
    return {value,complete,valid,hiddenDisabled:hidden.disabled,hasCode:Object.hasOwn(data,'code'),nativeSubmission:submitted.length===previous?null:submitted.at(-1)};
   };
   try{
    const initiallyDisabled=capture();
    setDisabled(false);binding.refresh();const enabled=capture();
    binding.setValue('789');unrelated.value='edited';
    setDisabled(true);binding.refresh();reset.click();
    // Reset synchronization runs after the browser restores the form values.
    await new Promise(resolve=>setTimeout(resolve,0));
    const disabledAfterReset=capture();
    setDisabled(false);binding.refresh();const reenabled=capture();
    binding.destroy();
    results.push({mode,kind,baseline,initiallyDisabled,enabled,disabledAfterReset,reenabled,changes,completed,restored:!hidden.disabled});
   }finally{binding.destroy();host.remove();}
  }
  return results;
 });
 for(const {mode,kind,baseline,initiallyDisabled,enabled,disabledAfterReset,reenabled,changes,completed,restored} of results){
  const complete=baseline==='123';
  expect(initiallyDisabled,`${mode}/${kind}/${baseline}`).toEqual({value:baseline,complete,valid:true,hiddenDisabled:true,hasCode:false,nativeSubmission:{other:'original'}});
  expect(enabled).toEqual({value:baseline,complete,valid:complete,hiddenDisabled:false,hasCode:true,nativeSubmission:complete?{code:baseline,other:'original'}:null});
  expect(disabledAfterReset).toEqual(initiallyDisabled);
  expect(reenabled).toEqual(enabled);
  expect(changes).toEqual([baseline]);
  expect(completed).toEqual([]);
  expect(restored).toBe(true);
 }
 expect(results).toHaveLength(30);
});

test('read-only OTP slots keep their canonical form value',async({page})=>{
 const result=await page.evaluate(()=>{
  const form=document.createElement('form'),slots=Array.from({length:3},()=>document.createElement('input'));
  const hidden=document.createElement('input');hidden.type='hidden';hidden.name='code';
  form.append(...slots,hidden);document.body.append(form);
  slots[1].readOnly=true;
  const binding=window.mountOtpInput({inputs:slots,hidden,value:'123',required:true});
  try{
   return {disabled:hidden.disabled,value:new FormData(form).get('code'),valid:binding.getSnapshot().valid};
  }finally{binding.destroy();form.remove();}
 });
 expect(result).toEqual({disabled:false,value:'123',valid:true});
});

test('email suggestions preserve case and canonical form values, with native reset',async({page})=>{
 const plain=page.getByLabel('Plain email');await plain.fill('Case@ex');
 await expect(page.locator('datalist option')).toHaveCount(2);
 expect(await page.locator('datalist option').evaluateAll(nodes=>nodes.map(node=>node.value))).toEqual(['Case@example.com','Case@example.net']);
 const listId=await plain.getAttribute('list');expect(listId).toBeTruthy();
 expect(await plain.evaluate(el=>el.list?.id)).toBe(listId);
 await plain.fill('Case@example.net');
 await expect(page.locator('datalist option')).toHaveCount(0);
 await page.getByLabel('Account').fill('User');
 await page.getByLabel('Domain').selectOption('example.net');
 await expect(page.locator('#address')).toHaveValue('User@example.net');
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('address'))).toBe('User@example.net');
 await page.getByLabel('Account').fill('Other@example.org');
 await expect(page.locator('#address')).toHaveValue('Other@example.org');
 await page.getByRole('button',{name:'Reset'}).click();await expect(page.locator('#address')).toHaveValue('');
 await expect(page.getByLabel('Domain')).toHaveValue('example.com');
 await page.evaluate(()=>{window.email.destroy();window.combined.destroy();});
 await expect(page.locator('datalist')).toHaveCount(0);await expect(plain).not.toHaveAttribute('list');
});

test('native phone formatting, country switch and form reset preserve canonical values',async({page})=>{
 const phone=page.getByLabel('Phone',{exact:true}),country=page.getByLabel('Country',{exact:true});
 await phone.fill('4155552671');
 await expect(page.locator('#phone-value')).toHaveValue('+14155552671');
 expect(await phone.evaluate(el=>el.checkValidity())).toBe(true);
 await country.selectOption('GB');await expect(page.locator('#phone-value')).toHaveValue('+444155552671');
 await phone.fill('2079460018');await expect(page.locator('#phone-value')).toHaveValue('+442079460018');
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('phone'))).toBe('+442079460018');
 await page.getByRole('button',{name:'Reset'}).click();await expect(country).toHaveValue('US');await expect(phone).toHaveValue('');
 expect(await phone.evaluate(el=>el.checkValidity())).toBe(false);
 await page.evaluate(()=>window.phone.destroy());await expect(country.locator('option')).toHaveCount(0);
});
test('native currency localizes display and preserves exact step and form value',async({page})=>{
 const amount=page.getByRole('spinbutton',{name:'Amount'});
 await expect(amount).toHaveValue('12.50');await amount.focus();await expect(amount).toHaveValue('12.5');
 await amount.fill('0.2');await page.keyboard.press('ArrowUp');await expect(amount).toHaveValue('0.3');
 await page.getByRole('button',{name:'Increase'}).click();await expect(amount).toHaveValue('0.4');await expect(amount).toBeFocused();
 await amount.fill('105');await expect(amount).toHaveValue('105');
 expect(await page.evaluate(()=>window.amount.getSnapshot())).toMatchObject({value:105,valid:false});
 expect(await amount.evaluate(el=>el.checkValidity())).toBe(false);
 await page.getByRole('button',{name:'Reset'}).click();await expect(amount).toHaveValue('12.50');
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('amount'))).toBe('12.5');
 await page.evaluate(()=>window.amount.destroy());await expect(page.locator('#amount')).not.toHaveAttribute('role');
});
test('native password strength is local, visibility resets and teardown restores attributes',async({page})=>{
 const input=page.getByLabel('Password',{exact:true});
 await input.fill('a-long-example-password-2026');
 await expect.poll(()=>page.evaluate(()=>window.password.getSnapshot().status)).toBe('ready');
 expect(await page.evaluate(()=>Object.keys(window.password.getSnapshot()).sort())).toEqual(['score','status']);
 await page.getByRole('button',{name:'Показать пароль'}).click();await expect(input).toHaveAttribute('type','text');
 await page.getByRole('button',{name:'Reset'}).click();await expect(input).toHaveAttribute('type','password');
 await expect(input).toHaveValue('');await expect.poll(()=>page.evaluate(()=>window.password.getSnapshot().status)).toBe('idle');
 await page.evaluate(()=>window.password.destroy());await expect(page.locator('#toggle')).not.toHaveAttribute('aria-controls');
});

test('native tags share suggestion rules, keyboard editing and repeated canonical form values',async({page})=>{
 const input=page.getByRole('combobox',{name:'Tags'}),host=page.locator('#tags-host');
 await input.fill('cafe'); await input.press('Enter');
 await expect.poll(()=>page.evaluate(()=>window.tagRejections.at(-1)?.reason)).toBe('duplicate');
 await input.fill('Type');await input.press('ArrowDown');
 await expect(input).toHaveAttribute('aria-expanded','true');
 const active=await input.getAttribute('aria-activedescendant');
 expect(active).toBeTruthy();await expect(host.locator('[aria-selected=true]')).toHaveAttribute('id',active);
 await input.press('Enter');
 await expect.poll(()=>page.evaluate(()=>window.tags.getSnapshot().values)).toEqual(['Café','TypeScript']);
 await input.fill('blocked');await input.press('Enter');
 await expect.poll(()=>page.evaluate(()=>window.tagRejections.at(-1)?.reason)).toBe('notInList');
 await input.fill('');await input.press('ArrowLeft');await page.keyboard.press('F2');
 const editor=host.locator('input.palm-ui-tag-input__editor:not(.palm-ui-tag-input__draft)');
 await expect(editor).toBeFocused();await editor.fill('JS');await editor.press('Enter');
 expect(await page.evaluate(()=>new FormData(document.getElementById('form')).getAll('tags'))).toEqual(['Café','JS']);
 await input.focus();await input.fill('last,');
 await expect.poll(()=>page.evaluate(()=>window.tags.getSnapshot().values)).toEqual(['Café','JS','last']);
 await expect(input).toHaveJSProperty('readOnly',true);
 await page.getByRole('button',{name:'Очистить теги'}).click();
 expect(await input.evaluate(el=>el.checkValidity())).toBe(false);
 await page.getByRole('button',{name:'Reset'}).click();
 await expect.poll(()=>page.evaluate(()=>window.tags.getSnapshot().values)).toEqual(['Café']);
 expect(await input.evaluate(el=>el.checkValidity())).toBe(true);
});

test('native tag paste, IME, safe text, external form ownership and teardown',async({page})=>{
 const input=page.getByRole('combobox',{name:'Tags'}),host=page.locator('#tags-host');
 await input.focus();
 await dispatchTextPaste(input,'a\nb');
 expect(await page.evaluate(()=>window.tags.getSnapshot().values)).toEqual(['Café','a','b']);
 await page.evaluate(()=>window.tags.setValue([]));
 await input.evaluate(el=>{
  el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
  el.value='漢,';el.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
 });
 expect(await page.evaluate(()=>window.tags.getSnapshot().values)).toEqual([]);
 await input.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})));
 expect(await page.evaluate(()=>window.tags.getSnapshot().values)).toEqual(['漢']);
 await page.evaluate(()=>window.tags.setValue(['<img src=x onerror=alert(1)>']));
 await expect(host.locator('img')).toHaveCount(0);await expect(host.locator('.palm-ui-tag-input__label')).toHaveText('<img src=x onerror=alert(1)>');
 expect(await page.evaluate(()=>{
  const root=document.createElement('div');root.textContent='keep';document.body.append(root);
  const binding=window.mountTagInput(root,{form:'form',name:'external',value:['one','two']});
  let rejected=false;try{window.mountTagInput(root)}catch{rejected=true}
  const data=new FormData(document.getElementById('form')).getAll('external');
  binding.destroy();binding.destroy();
  const keep=root.textContent;const again=window.mountTagInput(root);again.destroy();root.remove();
  return {data,keep,rejected};
 })).toEqual({data:['one','two'],keep:'keep',rejected:true});
 await page.evaluate(()=>window.tags.destroy());
 await expect(host.locator('.palm-ui-tag-input')).toHaveCount(0);
});

test('currency hold uses exact steps, stops at bound and cancels on release or destroy',async({page})=>{
 const input=page.getByRole('spinbutton',{name:'Amount'}),plus=page.getByRole('button',{name:'Increase'});
 await input.focus();await page.evaluate(()=>window.amount.setValue(99.7));await expect(input).toHaveValue('99.7');
 await page.clock.install();await plus.hover();await page.mouse.down();await page.clock.runFor(550);
 await expect(input).toHaveValue('100');await expect(plus).toBeDisabled();await page.mouse.up();
 await page.clock.runFor(1000);await expect(input).toHaveValue('100');
 await page.evaluate(()=>window.amount.setValue(2));await plus.hover();await page.mouse.down();await page.clock.runFor(450);
 expect(await page.evaluate(()=>window.amount.getSnapshot().value)).toBeGreaterThan(2.1);
 await page.mouse.up();const released=await input.inputValue();await page.clock.runFor(1000);await expect(input).toHaveValue(released);
 await plus.hover();await page.mouse.down();await page.evaluate(()=>window.amount.destroy());const editor=page.locator('#amount'),destroyed=await editor.inputValue();await expect(editor).not.toHaveAttribute('role');await page.clock.runFor(1200);await page.mouse.up();await expect(editor).toHaveValue(destroyed);
});

test('composed email accepts an independent custom domain picker without a native select',async({page})=>{
 await page.evaluate(()=>{
   const input=document.createElement('input'),hidden=document.createElement('input');
   input.id='custom-email';input.type='text';hidden.id='custom-address';hidden.type='hidden';hidden.name='custom-address';
   document.querySelector('#form').append(input,hidden);
   window.custom=window.mountEmailInput({input,hidden,composed:true,value:'Case@example.com',domains:['example.com','example.net']});
 });
 const local=page.locator('#custom-email'),hidden=page.locator('#custom-address');
 await expect(local).toHaveValue('Case');await expect(hidden).toHaveValue('Case@example.com');
 await page.evaluate(()=>window.custom.setDomain('@EXAMPLE.NET'));
 await expect(hidden).toHaveValue('Case@example.net');
 await local.fill('Other@example.org');await expect(local).toHaveValue('Other');await expect(hidden).toHaveValue('Other@example.org');
 await local.fill('');await page.evaluate(()=>window.custom.setDomain('example.net'));await expect(hidden).toHaveValue('');
 await local.fill('New');await expect(hidden).toHaveValue('New@example.net');
 await page.getByRole('button',{name:'Reset'}).click();await expect(hidden).toHaveValue('Case@example.com');
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('custom-address'))).toBe('Case@example.com');
 await page.evaluate(()=>{window.custom.destroy();window.custom.destroy();});
 await expect(local).not.toHaveAttribute('list');
});

test('themed email suggestions preserve case, keyboard focus and clean up their owned popup',async({page})=>{
 await page.evaluate(()=>{
   const frame=document.createElement('div'),input=document.createElement('input');
   frame.style.width='260px';input.type='email';input.id='styled-email';input.setAttribute('aria-label','Styled email');
   input.setAttribute('aria-describedby','keep-description');frame.append(input);document.body.prepend(frame);
   window.styled=window.mountEmailInput({input,domains:['example.com','example.net','example.net.uk'],suggestionPopup:{anchor:frame,label:'Email domains'}});
 });
 const input=page.getByRole('combobox',{name:'Styled email'}),list=page.getByRole('listbox',{name:'Email domains'});
 await input.fill('Case@ex');await expect(list).toBeVisible();
 await expect(list.getByRole('option')).toHaveText(['Case@example.com','Case@example.net','Case@example.net.uk']);
 await expect(input).toHaveAttribute('aria-expanded','true');await expect(input).toBeFocused();
 await page.keyboard.press('ArrowDown');await expect(list.getByRole('option',{name:'Case@example.net',exact:true})).toHaveAttribute('aria-selected','true');
 await page.keyboard.press('Enter');await expect(input).toHaveValue('Case@example.net');await expect(list).toHaveCount(0);await expect(input).toBeFocused();
 await page.keyboard.press('ArrowDown');await expect(list).toBeVisible();
 await page.keyboard.press('Escape');await expect(list).toHaveCount(0);await expect(input).toHaveAttribute('aria-expanded','false');
 await input.fill('Other@ex');await list.getByRole('option',{name:'Other@example.com',exact:true}).click();
 await expect(input).toHaveValue('Other@example.com');await expect(input).toBeFocused();
 await input.fill('Another@ex');await expect(list).toBeVisible();await page.evaluate(()=>window.styled.destroy());
 const restored=page.locator('#styled-email');await expect(restored).toHaveAttribute('type','email');await expect(restored).not.toHaveAttribute('role');
 await expect(restored).toHaveAttribute('aria-describedby','keep-description');await expect(list).toHaveCount(0);
});

test('email and OTP subscribers may dispose bindings during edit without overwriting restored validity',async({page})=>{
 const result=await page.evaluate(()=>{
   const input=document.createElement('input'),domain=document.createElement('select'),hidden=document.createElement('input');
   input.type='text';hidden.type='hidden';domain.add(new Option('Original','original.org'));input.setCustomValidity('original email validity');
   document.getElementById('form').append(input,domain,hidden);
   const originalOption=domain.firstElementChild,observed=[];
   const email=window.mountEmailInput({input,domain,hidden,domains:['example.com'],defaultDomain:'example.com'});
   email.subscribe(()=>{observed.push({kind:'email',value:email.getSnapshot().value});email.destroy();});
   input.value='Case';input.dispatchEvent(new Event('input',{bubbles:true}));
   window.otp.destroy();
   const slots=[...document.querySelectorAll('#otp input:not([type=hidden])')],code=document.getElementById('code');
   slots[0].setCustomValidity('original otp validity');
   const otp=window.mountOtpInput({inputs:slots,hidden:code,value:'',required:true});
   otp.subscribe(()=>{observed.push({kind:'otp',value:otp.getSnapshot().value});otp.destroy();});
   slots[0].value='1';slots[0].dispatchEvent(new Event('input',{bubbles:true}));
   return {observed,sameOption:domain.firstElementChild===originalOption,domain:domain.value,emailValidity:input.validationMessage,otpValidity:slots[0].validationMessage};
 });
 expect(result).toEqual({observed:[{kind:'email',value:'Case@example.com'},{kind:'otp',value:'1'}],sameOption:true,domain:'original.org',emailValidity:'original email validity',otpValidity:'original otp validity'});
});

test('currency replaces the full formatted value on first focus and fill',async({page})=>{
 const input=page.getByRole('spinbutton',{name:'Amount'});
 await expect(input).not.toBeFocused();
 await page.evaluate(()=>window.amount.setValue(1));
 await expect(input).toHaveValue('1.00');
 // fill() selects the existing text while focusing a previously blurred input.
 await input.fill('12.50');
 await expect(input).toHaveValue('12.50');
 expect(await page.evaluate(()=>window.amount.getSnapshot().value)).toBe(12.5);
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('amount'))).toBe('12.5');
 await page.getByRole('button',{name:'Reset'}).focus();
 await expect(input).toHaveValue('12.50');
 await input.fill('7.25');
 expect(await page.evaluate(()=>window.amount.getSnapshot().value)).toBe(7.25);
});

test('deferred native resets cannot replace newer email, phone, currency or password values',async({page})=>{
 const result=await page.evaluate(async()=>{
   const form=document.querySelector('#form'),tick=()=>new Promise(resolve=>setTimeout(resolve,30));
   const read=()=>{const data=new FormData(form);return {
     email:data.get('email'),address:data.get('address'),domain:document.querySelector('#domain').value,
     phone:data.get('phone'),country:document.querySelector('#country').value,
     amount:data.get('amount'),password:data.get('password')
   }};
   function write(){
     window.email.setValue('Case@example.net');
     window.combined.setValue('Other@example.net');
     window.phone.setValue('+442079460018');
     window.amount.setValue(42.25);
     window.password.setValue('new-password');
   }
   form.reset();write();await tick();const afterUpdate=read();
   form.addEventListener('reset',write,{once:true});form.reset();await tick();const duringReset=read();
   form.reset();write();await tick();const sameValue=read();
   form.addEventListener('reset',event=>event.preventDefault(),{once:true});form.reset();await tick();const canceled=read();
   form.reset();await tick();const reset=read();
   return {afterUpdate,duringReset,sameValue,canceled,reset};
 });
 const expected={email:'Case@example.net',address:'Other@example.net',domain:'example.net',phone:'+442079460018',country:'GB',amount:'42.25',password:'new-password'};
 expect(result).toEqual({afterUpdate:expected,duringReset:expected,sameValue:expected,canceled:expected,reset:{email:'',address:'',domain:'example.com',phone:'',country:'US',amount:'12.5',password:''}});
});

test('native password generates local IDs and restores original attributes in shadow roots',async({page})=>{
 const result=await page.evaluate(async()=>{
   const {mountPasswordInput}=await import('/dist/index.js');
   const records=[];
   for(const mode of ['open','closed']){
     const host=document.createElement('div');document.body.append(host);
     const tree=host.attachShadow({mode}),input=document.createElement('input'),toggle=document.createElement('button');
     input.type='password';input.value='example';toggle.type='button';tree.append(input,toggle);
     const binding=mountPasswordInput({input,toggle,strength:false});
     try{
       const local=tree.getElementById(input.id)===input;
       const controls=toggle.getAttribute('aria-controls')===input.id;
       toggle.click();
       const visible=input.type==='text';
       binding.destroy();
       records.push({local,controls,visible,restored:!input.id&&!toggle.hasAttribute('aria-controls')&&input.type==='password'});
     }finally{binding.destroy();host.remove();}
   }
   return records;
 });
 expect(result).toEqual(Array.from({length:2},()=>({local:true,controls:true,visible:true,restored:true})));
});

test('native tag reset preserves newer selections and drafts',async({page})=>{
 const result=await page.evaluate(async()=>{
   const form=document.querySelector('#form'),tags=window.tags,tick=()=>new Promise(resolve=>setTimeout(resolve,30));
   const read=()=>({values:tags.getSnapshot().values,draft:tags.input.value,serialized:new FormData(form).getAll('tags')});
   form.reset();tags.setValue(['new']);await tick();const afterUpdate=read();
   form.addEventListener('reset',()=>tags.setValue(['other']),{once:true});
   form.reset();await tick();const duringReset=read();
   form.reset();tags.setValue(['other']);await tick();const sameValue=read();
   form.reset();tags.input.value='draft';tags.input.dispatchEvent(new InputEvent('input',{bubbles:true}));await tick();const afterEdit=read();
   form.reset();await tick();const reset=read();
   return {afterUpdate,duringReset,sameValue,afterEdit,reset};
 });
 expect(result).toEqual({afterUpdate:{values:['new'],draft:'',serialized:['new']},duringReset:{values:['other'],draft:'',serialized:['other']},sameValue:{values:['other'],draft:'',serialized:['other']},afterEdit:{values:['other'],draft:'draft',serialized:['other']},reset:{values:['Café'],draft:'',serialized:['Café']}});
});

test('low-level number binding ignores resets superseded by newer controller writes',async({page})=>{
 const result=await page.evaluate(async()=>{
   const {createNumberController,mountNumberInput}=await import('/dist/index.js');
   const form=document.createElement('form'),input=document.createElement('input');input.name='number';form.append(input);document.body.append(form);
   const controller=createNumberController({value:1}),binding=mountNumberInput(input,controller);
   const tick=()=>new Promise(resolve=>setTimeout(resolve,30));
   const read=()=>[controller.getSnapshot().value,input.value,new FormData(form).get('number')];
   try{
     form.reset();controller.setValue(2);await tick();const afterUpdate=read();
     form.addEventListener('reset',()=>controller.setValue(3),{once:true});form.reset();await tick();const duringReset=read();
     form.reset();controller.setValue(3);await tick();const sameValue=read();
     form.reset();input.value='bad';input.dispatchEvent(new InputEvent('input',{bubbles:true}));await tick();const draft=read();
     form.reset();await tick();const reset=read();
     return {afterUpdate,duringReset,sameValue,draft,reset};
   }finally{binding.destroy();controller.destroy();form.remove();}
 });
 expect(result).toEqual({afterUpdate:[2,'2','2'],duringReset:[3,'3','3'],sameValue:[3,'3','3'],draft:[3,'bad','bad'],reset:[1,'1','1']});
});

for (const mode of ['open','closed']) {
 test('email suggestions preserve internal pointer interactions in '+mode+' nested shadow roots',async({page})=>{
  const result=await page.evaluate(async mode=>{
   const {createEmailSuggestionPopup}=await import('/dist/email-popup.js');
   const outer=document.createElement('div');document.body.prepend(outer);
   const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);
   const tree=inner.attachShadow({mode}),anchor=document.createElement('div'),input=document.createElement('input'),sibling=document.createElement('button');
   anchor.append(input);tree.append(anchor,sibling);input.value='Case@ex';
   const chosen=[],popup=createEmailSuggestionPopup(input,{anchor},['example.com','example.net'],()=>input.value,()=>false,value=>{input.value=value;chosen.push(value);});
   const pointer=target=>target.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,composed:true,cancelable:true}));
   const open=()=>input.getAttribute('aria-expanded')==='true';
   try {
    input.focus();const opened=open();
    pointer(input);const inputInside=open();
    let row=tree.querySelector('[role=option]');pointer(row);const popupInside=open();
    row.click();const selected=input.value,closed=!open();
    input.value='Other@ex';popup.refresh();pointer(sibling);const siblingClosed=!open();
    input.value='Third@ex';popup.refresh();pointer(document.body);const documentClosed=!open();
    return {opened,inputInside,popupInside,selected,closed,siblingClosed,documentClosed,chosen};
   } finally {popup.destroy();outer.remove();}
  },mode);
  expect(result).toEqual({opened:true,inputInside:true,popupInside:true,selected:'Case@example.com',closed:true,siblingClosed:true,documentClosed:true,chosen:['Case@example.com']});
 });
}

for (const mode of ['open','closed']) {
 test('native tag suggestions accept pointer interaction inside '+mode+' shadow roots',async({page})=>{
  const result=await page.evaluate(mode=>{
   const outer=document.createElement('div');document.body.prepend(outer);
   const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);
   const tree=inner.attachShadow({mode}),host=document.createElement('div'),sibling=document.createElement('button');
   tree.append(host,sibling);const binding=window.mountTagInput(host,{suggestions:['Alpha','Beta'],addOnBlur:false});
   const input=binding.input,open=()=>input.getAttribute('aria-expanded')==='true';
   const pointer=target=>target.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,composed:true,cancelable:true}));
   const type=value=>{input.value=value;input.dispatchEvent(new InputEvent('input',{bubbles:true}));};
   try{
    input.focus();type('Al');const opened=open();
    pointer(input);const inputInside=open();
    const row=host.querySelector('[data-option-index]');pointer(row);const popupInside=open();
    row.click();const selected=binding.getSnapshot().values;
    type('Be');const reopened=open();pointer(sibling);const siblingClosed=!open();
    type('B');const openedAgain=open();pointer(document.body);const documentClosed=!open();
    return {opened,inputInside,popupInside,selected,reopened,siblingClosed,openedAgain,documentClosed};
   }finally{binding.destroy();outer.remove();}
  },mode);
  expect(result).toEqual({opened:true,inputInside:true,popupInside:true,selected:['Alpha'],reopened:true,siblingClosed:true,openedAgain:true,documentClosed:true});
 });
}

test('low-level number binding synchronizes effective bounds without changing value snapshots', async ({page}) => {
 const result=await page.evaluate(async()=>{
  const {createNumberController,mountNumberInput}=await import('/dist/index.js');
  const results=[];
  for(const mode of ['document','open','closed'])for(const authored of [false,true]){
   const host=document.createElement('div');document.body.append(host);
   const root=mode==='document'?host:host.attachShadow({mode});
   const input=document.createElement('input');root.append(input);
   if(authored){input.setAttribute('role','textbox');input.setAttribute('aria-valuemin','0');input.setAttribute('aria-valuemax','100');input.setAttribute('aria-valuenow','42');}
   const controller=createNumberController({value:5,min:2,max:8});
   const read=()=>['role','aria-valuemin','aria-valuemax','aria-valuenow'].map(name=>input.getAttribute(name));
   const original=read(),binding=mountNumberInput(input,controller);
   try{
    const initial=read();controller.step(1,100);const capped=read();
    controller.setValue(3);const unchanged=controller.getSnapshot();let notifications=0;
    const stop=controller.subscribe(()=>notifications++);
    try{
     controller.configure({min:-1});const oneSided=read();
     const stable=controller.getSnapshot()===unchanged&&notifications===0;
     controller.configure({max:4});const upperOnly=read();
     binding.destroy();const restored=read();
     controller.configure({min:0,max:10});const afterDestroy=read();
     results.push({initial,capped,oneSided,upperOnly,stable,restored:JSON.stringify(restored)===JSON.stringify(original),afterDestroy:JSON.stringify(afterDestroy)===JSON.stringify(original)});
    }finally{stop();}
   }finally{binding.destroy();controller.destroy();host.remove();}
  }
  return results;
 });
 expect(result).toHaveLength(6);
 for(const entry of result)expect(entry).toEqual({initial:['spinbutton','2','8','5'],capped:['spinbutton','2','8','8'],oneSided:['spinbutton','-1',null,'3'],upperOnly:['spinbutton',null,'4','3'],stable:true,restored:true,afterDestroy:true});
});

test('currency range metadata never publishes inverted quantized bounds',async({page})=>{
 const result=await page.evaluate(async()=>{
  const {mountCurrencyInput}=await import('/dist/index.js');
  const results=[];
  for(const [min,max] of [[0.001,0.009],[0.001,0.019],[0,1]]){
   const form=document.createElement('form'),input=document.createElement('input'),hidden=document.createElement('input');
   const increment=document.createElement('button'),decrement=document.createElement('button');
   increment.type=decrement.type='button';hidden.type='hidden';hidden.name='amount';
   input.required=true;input.setAttribute('aria-valuemin','-10');input.setAttribute('aria-valuemax','10');
   form.append(input,hidden,increment,decrement);document.body.append(form);
   const submitted=[];form.addEventListener('submit',event=>{event.preventDefault();submitted.push(new FormData(form).get('amount'));});
   const binding=mountCurrencyInput({input,hidden,increment,decrement,value:0.01,min,max,precision:2,locale:'en-US',currency:'USD',step:0.01});
   const bounds=()=>[input.getAttribute('aria-valuemin'),input.getAttribute('aria-valuemax')];
   try{
    const initial={bounds:bounds(),valid:input.checkValidity(),incrementDisabled:increment.disabled,decrementDisabled:decrement.disabled};
    const stepped=binding.step(1);form.requestSubmit();
    const value=binding.getSnapshot().value;binding.destroy();
    results.push({initial,stepped,value,submitted,restored:bounds()});
   }finally{binding.destroy();form.remove();}
  }
  return results;
 });
 expect(result).toEqual([
  {initial:{bounds:[null,null],valid:false,incrementDisabled:true,decrementDisabled:true},stepped:false,value:0.01,submitted:[],restored:['-10','10']},
  {initial:{bounds:['0.01','0.01'],valid:true,incrementDisabled:true,decrementDisabled:true},stepped:false,value:0.01,submitted:['0.01'],restored:['-10','10']},
  {initial:{bounds:['0','1'],valid:true,incrementDisabled:false,decrementDisabled:false},stepped:true,value:0.02,submitted:['0.02'],restored:['-10','10']},
 ]);
});

for(const international of [true,false]){
 test('sequential international phone entry matches single-event fill ('+(international?'international':'national')+' presentation)',async({page})=>{
  await page.evaluate(async international=>{
   const {mountPhoneInput}=await import('/dist/index.js');
   const entries={};
   for(const name of ['sequential','single']){
    const form=document.createElement('form'),input=document.createElement('input'),hidden=document.createElement('input');
    const countrySelect=document.createElement('select');input.type='tel';input.id='phone-'+name;input.required=true;
    hidden.type='hidden';hidden.name='phone';form.append(input,countrySelect,hidden);document.body.append(form);
    const binding=mountPhoneInput({input,hidden,countrySelect,country:'US',countries:['US','GB'],international});
    entries[name]={form,input,hidden,countrySelect,binding};
   }
   window.auditPhone=entries;
  },international);
  const sequential=page.locator('#phone-sequential'),single=page.locator('#phone-single');
  await sequential.focus();await sequential.pressSequentially('+');
  await expect(sequential).toHaveValue('+');
  expect(await sequential.evaluate(input=>input.selectionStart)).toBe(1);
  await sequential.pressSequentially('442079460018');
  await single.fill('+442079460018');
  const result=await page.evaluate(()=>Object.fromEntries(Object.entries(window.auditPhone).map(([name,{form,input,countrySelect,binding}])=>[name,{
   display:input.value,submitted:new FormData(form).get('phone'),country:countrySelect.value,model:binding.getSnapshot().value,valid:input.checkValidity()
  }])));
  const expected={display:international?'+44 20 7946 0018':'20 7946 0018',submitted:'+442079460018',country:'GB',model:'+442079460018',valid:true};
  expect(result).toEqual({sequential:expected,single:expected});
 });
}

test('native tag navigation retains rows when the canonical suggestions are unchanged',async({page})=>{
 const result=await page.evaluate(()=>{
  const host=document.createElement('div');host.style.cssText='position:fixed;top:24px;left:24px;width:280px';document.body.append(host);
  const binding=window.mountTagInput(host,{suggestions:['Alpha','Beta'],openOnFocus:true});
  try{
   binding.focus();
   const old=[...host.querySelectorAll('[role=option]')];
   binding.input.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
   const current=[...host.querySelectorAll('[role=option]')];
   return {count:old.length,retained:old.every((row,index)=>row===current[index]),active:current.find(row=>row.id===binding.input.getAttribute('aria-activedescendant'))?.textContent};
  }finally{binding.destroy();host.remove();}
 });
 expect(result).toEqual({count:2,retained:true,active:'Alpha'});
});

test('native tag ARIA references belong uniquely to the mounted hint and option despite reserved IDs',async({page})=>{
 const results=await page.evaluate(()=>{
  const results=[];
  for(const mode of ['document','open','closed'])for(const kind of ['description','option','both','none']){
   const outer=document.createElement('div');outer.style.cssText='position:fixed;top:24px;left:24px;width:280px';document.body.append(outer);
   const tree=mode==='document'?document:outer.attachShadow({mode}),container=mode==='document'?outer:tree;
   const probeHost=document.createElement('div'),host=document.createElement('div');container.append(probeHost);
   const probe=window.mountTagInput(probeHost);const prefix=probe.input.id.replace(/\d+$/,number=>String(Number(number)+1));probe.destroy();probeHost.remove();
   const reservations=[];
   for(const suffix of [...(kind==='description'||kind==='both'?['-description']:[]),...(kind==='option'||kind==='both'?['-list-0','-list-1']:[])]){
    const reservation=document.createElement('span');reservation.id=prefix+suffix;reservation.textContent='Caller-owned';container.append(reservation);reservations.push({node:reservation,id:reservation.id});
   }
   container.append(host);
   const binding=window.mountTagInput(host,{hint:'Own hint',suggestions:['Alpha','Beta'],openOnFocus:true});
   const read=(attribute,expectedRole)=>{
    const id=binding.input.getAttribute(attribute),matches=[...tree.querySelectorAll('[id]')].filter(node=>node.id===id);
    const node=tree.getElementById(id);
    return {count:matches.length,own:host.contains(node),text:node?.textContent,role:expectedRole?node?.getAttribute('role'):null};
   };
   const down=()=>binding.input.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
   try{
    binding.focus();down();
    const description=read('aria-describedby',false),first=read('aria-activedescendant',true);
    down();const second=read('aria-activedescendant',true);
    binding.destroy();
    results.push({mode,kind,description,first,second,untouched:reservations.every(({node,id})=>node.isConnected&&node.id===id&&node.textContent==='Caller-owned')});
   }finally{binding.destroy();outer.remove();}
  }
  return results;
 });
 expect(results).toHaveLength(12);
 for(const {mode,kind,description,first,second,untouched} of results){
  expect(description,`${mode}/${kind}/description`).toEqual({count:1,own:true,text:'Own hint',role:null});
  expect(first,`${mode}/${kind}/first`).toEqual({count:1,own:true,text:'Alpha',role:'option'});
  expect(second,`${mode}/${kind}/second`).toEqual({count:1,own:true,text:'Beta',role:'option'});
  expect(untouched).toBe(true);
 }
});
