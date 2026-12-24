import {test,expect} from './coverage-fixture.mjs';

test('canceled native currency keyboard activation never commits with or without repeat',async({page})=>{
 await page.goto('/tests/browser/fixture.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');
 for(const holdToRepeat of [false,true])for(const canceled of [false,true])for(const key of ['Space','Enter']){
  await page.evaluate(async({holdToRepeat,canceled})=>{
   const {mountCurrencyInput}=await import('/dist/index.js');
   const form=document.createElement('form'),input=document.createElement('input'),hidden=document.createElement('input'),increment=document.createElement('button'),decrement=document.createElement('button'),submit=document.createElement('button');
   hidden.type='hidden';hidden.name='amount';increment.type=decrement.type='button';submit.type='submit';submit.textContent='Submit';form.append(input,hidden,increment,decrement,submit);document.body.append(form);
   const changes=[],clicks=[],submissions=[];
   form.addEventListener('click',event=>{if(event.target===increment&&canceled)event.preventDefault();},true);
   form.addEventListener('click',event=>{if(event.target===increment)clicks.push({trusted:event.isTrusted,canceled:event.defaultPrevented});});
   form.addEventListener('submit',event=>{event.preventDefault();submissions.push(new FormData(form).get('amount'));});
   const binding=mountCurrencyInput({input,hidden,increment,decrement,value:1,min:0,max:10,step:1,precision:2,locale:'en-US',currency:'USD',holdToRepeat,onChange:value=>changes.push(value)});
   increment.focus();if(!increment.matches(':focus'))throw Error('Fixture did not focus increment');
   window.currencyClickFixture={form,binding,hidden,submit,changes,clicks,submissions};
  },{holdToRepeat,canceled});
  try{
   await page.keyboard.press(key);
   const actual=await page.evaluate(()=>{const {binding,hidden,submit,changes,clicks,submissions}=window.currencyClickFixture;submit.click();return {value:binding.getSnapshot().value,payload:hidden.value,changes,clicks,submissions};});
   const value=canceled?1:2;
   expect(actual,`repeat=${holdToRepeat}/canceled=${canceled}/${key}`).toEqual({value,payload:String(value),changes:canceled?[]:[2],clicks:[{trusted:true,canceled}],submissions:[String(value)]});
  }finally{await page.evaluate(()=>{window.currencyClickFixture.binding.destroy();window.currencyClickFixture.form.remove();delete window.currencyClickFixture;});}
 }
});
