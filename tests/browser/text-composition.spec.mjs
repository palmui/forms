import {test,expect} from './coverage-fixture.mjs';

test('presentation updates preserve an uncommitted plain text composition',async({page})=>{
 await page.goto('/tests/browser/text-input.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');
 const results=await page.evaluate(async()=>{
  const {mountTextInput,mountInputField,mountInputGroup}=await import('/dist/index.js');
  const results=[];
  for(const [kind,mount] of [['text',mountTextInput],['field',mountInputField],['group',mountInputGroup]])for(const order of ['input-first','end-first'])for(const update of ['none','presentation','external']){
   const host=document.createElement('div');document.body.append(host);
   const changes=[],binding=mount(host,{label:'Text',value:'old',placeholder:'old hint',onChange:value=>changes.push(value)});
   const input=binding.input;
   const read=()=>({draft:input.value,value:binding.value,placeholder:input.placeholder,changes:[...changes]});
   try{
    binding.focus();
    input.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
    input.value='新';input.setSelectionRange(1,1);
    input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertCompositionText',data:'新',isComposing:true}));
    const before=read();
    if(update==='presentation')binding.update({placeholder:'new hint'});
    if(update==='external')binding.update({value:'new'});
    const during=read();
    const finalInput=()=>input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertCompositionText',data:'新',isComposing:false}));
    const end=()=>input.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'新'}));
    if(order==='input-first'){finalInput();end();}else{end();finalInput();}
    results.push({kind,order,update,before,during,after:read(),focused:input.matches(':focus')});
   }finally{binding.destroy();host.remove();}
  }
  return results;
 });
 expect(results).toHaveLength(18);
 for(const {kind,order,update,before,during,after,focused} of results){
  expect(before).toEqual({draft:'新',value:'old',placeholder:'old hint',changes:[]});
  const placeholder=update==='presentation'?'new hint':'old hint';
  const external=update==='external';
  expect(during,`${kind}/${order}/${update}`).toEqual({draft:external?'new':'新',value:external?'new':'old',placeholder,changes:[]});
  expect(after).toEqual({draft:external?'new':'新',value:external?'new':'新',placeholder,changes:external?[]:['新']});
  expect(focused).toBe(true);
 }
});
