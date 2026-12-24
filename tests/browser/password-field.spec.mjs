import {test,expect} from './coverage-fixture.mjs';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/password-field.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('password composition retains value, focus and selection with visibility, counter and presentation changes',async({page})=>{
 const input=page.getByLabel('Password',{exact:true}),root=page.locator('.palm-ui-password-input');
 await input.fill('example-2026');await expect(root.locator('.palm-ui-field-counter__text')).toHaveText('12 / 12');
 await expect(root.getByRole('meter')).toHaveAttribute('aria-valuenow','3');
 await input.evaluate(el=>el.setSelectionRange(2,5));await root.getByRole('button',{name:'Показать пароль'}).click();
 await expect(input).toHaveAttribute('type','text');await expect(input).toBeFocused();
 expect(await input.evaluate(el=>[el.selectionStart,el.selectionEnd])).toEqual([2,5]);
 await page.evaluate(()=>window.api.field.update({variant:'underline',underlineOrigin:'left',showIcon:false,strengthVariant:'progress'}));
 await expect(root.locator('.palm-ui-field')).toHaveClass(/palm-ui-field--underline/);await expect(root.locator('.palm-ui-input-adornment--leading')).toHaveCount(0);
 await expect(root.locator('.palm-ui-password-strength__fill')).toHaveCSS('transform','matrix(0.75, 0, 0, 1, 0, 0)');
 await expect(input).toHaveValue('example-2026');await expect(input).toBeFocused();
 expect(await page.evaluate(()=>new FormData(document.querySelector('#form')).get('password'))).toBe('example-2026');
 await page.getByRole('button',{name:'Reset'}).click();await expect(input).toHaveValue('');await expect(input).toHaveAttribute('type','password');
 expect(await page.evaluate(()=>window.api.visible)).toEqual([true,false]);
});
test('disabling assessment cancels entered work, ignores its late score and allows recovery',async({page})=>{
 const input=page.getByLabel('Password',{exact:true}),root=page.locator('.palm-ui-password-input');
 const read=()=>page.evaluate(()=>window.api.field.strength);
 await input.fill('fixture-one');
 await expect.poll(read).toEqual({status:'ready',score:3});
 await page.evaluate(()=>{
  window.jobs=[];
  window.api.field.update({strengthEstimator:(value,context)=>new Promise(resolve=>window.jobs.push({value,signal:context.signal,resolve}))});
 });
 await expect.poll(()=>page.evaluate(()=>window.jobs.map(job=>job.value))).toEqual(['fixture-one']);
 expect(await read()).toEqual({status:'pending',score:null});
 expect(await page.evaluate(()=>window.jobs[0].signal.aborted)).toBe(false);
 await page.evaluate(()=>window.api.field.update({showStrength:false}));
 await expect(root.locator('.palm-ui-password-strength')).toHaveCount(0);
 expect(await page.evaluate(()=>window.jobs[0].signal.aborted)).toBe(true);
 expect(await read()).toEqual({status:'idle',score:null});
 const count=await page.evaluate(()=>window.api.states.length);
 await page.evaluate(async()=>{window.jobs[0].resolve(4);await new Promise(resolve=>setTimeout(resolve,0));});
 expect(await read()).toEqual({status:'idle',score:null});
 expect(await page.evaluate(()=>window.api.states.length)).toBe(count);
 await page.evaluate(()=>window.api.field.update({showStrength:true}));
 await expect.poll(()=>page.evaluate(()=>window.jobs.length)).toBe(2);
 expect(await read()).toEqual({status:'pending',score:null});
 await page.evaluate(()=>window.jobs[1].resolve(2));
 await expect.poll(read).toEqual({status:'ready',score:2});
 await expect(root.getByRole('meter')).toHaveAttribute('aria-valuenow','2');
 expect(await page.evaluate(()=>({value:window.api.field.value,ready:window.api.states.filter(s=>s.status==='ready'),keys:window.api.states.map(s=>Object.keys(s).sort().join(','))}))).toMatchObject({
  value:'fixture-one',ready:[{status:'ready',score:3},{status:'ready',score:2}],
 });
 expect(await page.evaluate(()=>window.api.states.every(state=>Object.keys(state).sort().join(',')==='score,status'))).toBe(true);
});

test('destroy cancels a currently running assessment without publishing its late result',async({page})=>{
 const input=page.getByLabel('Password',{exact:true}),root=page.locator('.palm-ui-password-input');
 await page.evaluate(()=>{
  window.jobs=[];
  window.api.field.update({strengthEstimator:(value,context)=>new Promise(resolve=>window.jobs.push({value,signal:context.signal,resolve}))});
 });
 await input.fill('fixture-two');
 await expect.poll(()=>page.evaluate(()=>window.jobs.map(job=>job.value))).toEqual(['fixture-two']);
 expect(await page.evaluate(()=>window.api.field.strength)).toEqual({status:'pending',score:null});
 expect(await page.evaluate(()=>window.jobs[0].signal.aborted)).toBe(false);
 const before=await page.evaluate(()=>window.api.states.slice());
 await page.evaluate(()=>{window.api.field.destroy();window.api.field.destroy();});
 await expect(root).toHaveCount(0);await expect(page.locator('#keep')).toHaveText('Keep');
 expect(await page.evaluate(()=>window.jobs[0].signal.aborted)).toBe(true);
 await page.evaluate(async()=>{window.jobs[0].resolve(4);await new Promise(resolve=>setTimeout(resolve,0));});
 expect(await page.evaluate(()=>window.api.states)).toEqual(before);
 expect(await page.evaluate(()=>window.api.field.value)).toBe('');
});

for(const mode of ['document','open','closed']){
 test('password toggle preserves pointer focus and selection in '+mode,async({page})=>{
  const point=await page.evaluate(async mode=>{
   const {mountPasswordField}=await import('/dist/index.js');
   const outer=document.createElement('div');outer.style.cssText='position:fixed;top:24px;left:24px;width:280px';document.body.append(outer);
   const tree=mode==='document'?outer:outer.attachShadow({mode}),host=document.createElement('div');tree.append(host);
   const field=mountPasswordField(host,{value:'fixture-only',showStrength:false});
   const toggle=field.element.querySelector('.palm-ui-password-input__toggle');
   // Supply dimensions independent of document styles inside shadow roots.
   toggle.style.cssText='position:fixed;left:200px;top:80px;width:40px;height:40px;display:grid;place-items:center;z-index:100';
   toggle.querySelector('svg').style.cssText='width:20px;height:20px';
   field.focus();field.input.setSelectionRange(2,7);
   window.focusFixture={outer,field,toggle};
   const rect=toggle.getBoundingClientRect(),x=rect.x+rect.width/2,y=rect.y+rect.height/2;
   const hit=toggle.getRootNode().elementFromPoint(x,y);
   if(!toggle.contains(hit))throw Error('Fixture pointer misses toggle');
   return {x,y};
  },mode);
  try{
   await page.mouse.click(point.x,point.y);
   const read=()=>page.evaluate(()=>{
    const {field,toggle}=window.focusFixture;
    return {visible:field.visible,type:field.input.type,focused:field.input.matches(':focus'),selection:[field.input.selectionStart,field.input.selectionEnd],value:field.value,pressed:toggle.getAttribute('aria-pressed')};
   });
   expect(await read()).toEqual({visible:true,type:'text',focused:true,selection:[2,7],value:'fixture-only',pressed:'true'});
   // Keyboard activation must still work when the toggle itself owns focus.
   await page.evaluate(()=>window.focusFixture.toggle.focus());
   await page.keyboard.press('Space');
   expect(await read()).toEqual({visible:false,type:'password',focused:false,selection:[2,7],value:'fixture-only',pressed:'false'});
   expect(await page.evaluate(()=>window.focusFixture.toggle.matches(':focus'))).toBe(true);
  }finally{await page.evaluate(()=>{window.focusFixture.field.destroy();window.focusFixture.outer.remove();delete window.focusFixture;});}
 });
}

test('strength meter exposes configured descriptive values and removes its role when idle',async({page})=>{
 const input=page.getByLabel('Password',{exact:true}),meter=page.getByRole('meter');
 await page.evaluate(()=>window.api.field.update({strengthLabels:{3:'Good strength',2:'Fair strength'},strengthEstimator:value=>value==='fixture-good'?3:2}));
 await expect(meter).toHaveCount(0);
 await input.fill('fixture-good');
 await expect(meter).toHaveAttribute('aria-valuenow','3');
 await expect(meter).toHaveAttribute('aria-valuetext','Good strength');
 await input.fill('fixture-fair');
 await expect(meter).toHaveAttribute('aria-valuenow','2');
 await expect(meter).toHaveAttribute('aria-valuetext','Fair strength');
 await input.fill('');
 await expect(meter).toHaveCount(0);
 await expect(page.locator('.palm-ui-password-strength__bars')).not.toHaveAttribute('aria-valuetext',/./);
});
