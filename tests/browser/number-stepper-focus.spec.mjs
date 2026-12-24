import {test,expect} from './coverage-fixture.mjs';

for(const mode of ['document','open','closed']){
 test('number field layout preserves retained stepper focus in '+mode,async({page})=>{
  await page.goto('/tests/browser/number-field.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');
  for(const scenario of ['move','hint','input','outside','hidden','disabled']){
   const state=await page.evaluate(async({mode,scenario})=>{
    const {mountNumberField}=await import('/dist/index.js');
    const outer=document.createElement('div');document.body.append(outer);
    const tree=mode==='document'?outer:outer.attachShadow({mode}),host=document.createElement('div'),outside=document.createElement('button');
    outside.type='button';outside.textContent='Outside';tree.append(host,outside);
    const changes=[],clicks=[],field=mountNumberField(host,{value:5,min:0,max:10,onChange:value=>changes.push(value)});
    const increment=field.element.querySelector('[data-direction="increment"]');
    increment.addEventListener('click',e=>clicks.push({trusted:e.isTrusted,canceled:e.defaultPrevented}));
    const target=scenario==='input'?field.input:scenario==='outside'?outside:increment;
    target.focus();
    if(!target.matches(':focus'))throw Error('Fixture did not focus target');
    const patch=scenario==='hint'?{hint:'New hint'}:scenario==='hidden'?{controls:false}:scenario==='disabled'?{steppers:'split',disabled:true}:{steppers:'split'};
    let focusRestorations=0;increment.addEventListener('focus',()=>focusRestorations++);
    field.update(patch);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    window.numberFocusFixture={outer,field,increment,target,changes,clicks};
    return {connected:increment.isConnected,same:field.element.querySelector('[data-direction="increment"]')===increment,focused:target.matches(':focus'),disabled:increment.disabled,value:field.value,focusRestorations};
   },{mode,scenario});
   try{
    if(scenario==='hidden')expect(state).toMatchObject({connected:false,same:false,focused:false,value:5});
    else if(scenario==='disabled')expect(state).toMatchObject({connected:true,same:true,disabled:true,value:5,focusRestorations:0});
    else expect(state,`${mode}/${scenario}`).toMatchObject({connected:true,same:true,focused:true,disabled:false,value:5});
    if(scenario==='disabled'){
     await page.keyboard.press('Space');
     expect(await page.evaluate(()=>({value:window.numberFocusFixture.field.value,changes:window.numberFocusFixture.changes,clicks:window.numberFocusFixture.clicks}))).toEqual({value:5,changes:[],clicks:[]});
    }
    if(scenario==='move'||scenario==='hint'){
     await page.keyboard.press('Space');
     expect(await page.evaluate(()=>{const {field,increment,changes,clicks}=window.numberFocusFixture;return {focused:increment.matches(':focus'),value:field.value,changes,clicks};})).toEqual({focused:true,value:6,changes:[6],clicks:[{trusted:true,canceled:false}]});
    }
   }finally{await page.evaluate(()=>{window.numberFocusFixture.field.destroy();window.numberFocusFixture.outer.remove();delete window.numberFocusFixture;});}
  }
 });
}
