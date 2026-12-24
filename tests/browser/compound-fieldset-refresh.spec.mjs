import {test,expect} from './coverage-fixture.mjs';

for(const kind of ['email','phone'])for(const placement of ['shared','sibling'])for(const validity of ['valid','incomplete']){
 test(kind+' fieldset synchronization: '+placement+'/'+validity,async({page})=>{
  await page.goto('/tests/browser/fixture.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');
  const results=await page.evaluate(async({kind,placement,validity})=>{
   const {mountEmailInput,mountPhoneInput}=await import('/dist/index.js');
   const form=document.createElement('form'),group=document.createElement('fieldset'),input=document.createElement('input'),hidden=document.createElement('input'),picker=document.createElement('select'),other=document.createElement('input'),authored=document.createElement('option');
   input.type=kind==='phone'?'tel':'text';input.required=true;input.setAttribute('inputmode','text');if(validity==='valid')input.setCustomValidity('Original authored error');
   hidden.type='hidden';hidden.name='canonical';other.name='other';other.value='retained';
   authored.value=kind==='phone'?'US':'example.com';authored.textContent='Original option';picker.append(authored);
   group.append(input);form.append(group,other);(placement==='shared'?group:form).append(picker,hidden);document.body.append(form);
   const submitted=[],changes=[];form.addEventListener('submit',e=>{e.preventDefault();submitted.push(Object.fromEntries(new FormData(form)));});
   const baseline=kind==='email'?(validity==='valid'?'fixture@example.com':'fixture'):(validity==='valid'?'+12025550123':'+1202');
   group.disabled=validity==='incomplete';
   const binding=kind==='email'?mountEmailInput({input,hidden,domain:picker,value:baseline,domains:['example.com','example.net'],onChange:s=>changes.push(s.value)}):mountPhoneInput({input,hidden,countrySelect:picker,value:baseline,country:'US',countries:['US','GB'],onChange:s=>changes.push(s.value)});
   const capture=()=>{
    const previous=submitted.length;
    form.requestSubmit();
    return {visible:input.value,model:binding.getSnapshot().value,hiddenOwn:hidden.disabled,pickerOwn:picker.disabled,editorDisabled:input.matches(':disabled'),hiddenEffective:hidden.matches(':disabled'),pickerEffective:picker.matches(':disabled'),invalid:input.validity.customError,entries:Object.fromEntries(new FormData(form)),submitted:submitted.length===previous?null:submitted.at(-1)};
   };
   const update=()=>binding.setValue(binding.getSnapshot().value);
   try{
    let initial,disabledBefore,disabledAfter,enabledBefore,enabledAfter;
    if(validity==='valid'){
     initial=capture();group.disabled=true;disabledBefore=capture();update();disabledAfter=capture();
     group.disabled=false;enabledBefore=capture();update();enabledAfter=capture();
    }else{
     initial=capture();group.disabled=false;enabledBefore=capture();update();enabledAfter=capture();
     group.disabled=true;disabledBefore=capture();update();disabledAfter=capture();
    }
    group.disabled=false;
    binding.destroy();binding.destroy();
    return {baseline,initial,disabledBefore,disabledAfter,enabledBefore,enabledAfter,changes,restored:{editor:input.isConnected,hidden:hidden.isConnected,picker:picker.isConnected,option:picker.options.length===1&&picker.options[0]===authored,pickerValue:picker.value,hiddenDisabled:hidden.disabled,pickerDisabled:picker.disabled,inputMode:input.getAttribute('inputmode'),error:input.validationMessage}};
   }finally{binding.destroy();form.remove();}
  },{kind,placement,validity});
  const {baseline,initial,disabledBefore,disabledAfter,enabledBefore,enabledAfter,changes,restored}=results;
  const canonical={canonical:baseline,other:'retained'},excluded={other:'retained'};
  const valid=validity==='valid',shared=placement==='shared';
  const base={visible:initial.visible,model:baseline};
  expect(initial.visible).not.toBe('');
  const enabled={...base,hiddenOwn:false,pickerOwn:false,editorDisabled:false,hiddenEffective:false,pickerEffective:false,invalid:!valid,entries:canonical,submitted:valid?canonical:null};
  const disabled={...base,hiddenOwn:true,pickerOwn:true,editorDisabled:true,hiddenEffective:true,pickerEffective:true,invalid:false,entries:excluded,submitted:excluded};
  expect(initial).toEqual(valid?enabled:disabled);
  expect(disabledBefore).toEqual({...disabled,hiddenOwn:false,pickerOwn:false,hiddenEffective:shared,pickerEffective:shared,invalid:!valid,entries:shared?excluded:canonical,submitted:shared?excluded:canonical});
  expect(disabledAfter).toEqual(disabled);
  expect(enabledBefore).toEqual({...disabled,editorDisabled:false});
  expect(enabledAfter).toEqual(enabled);
  expect(changes).toEqual([]);
  expect(restored).toEqual({editor:true,hidden:true,picker:true,option:true,pickerValue:kind==='phone'?'US':'example.com',hiddenDisabled:false,pickerDisabled:false,inputMode:'text',error:valid?'Original authored error':''});
 });
}
