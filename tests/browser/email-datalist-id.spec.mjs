import {test,expect} from './coverage-fixture.mjs';

for(const mode of ['document','open','closed'])for(const type of ['email','text'])for(const collision of ['same-root','other-root','clean']){
 test('native Email datalist ownership '+mode+'/'+type+'/'+collision,async({page})=>{
  await page.goto('/tests/browser/id-ownership.html');
  await page.evaluate(async({mode,type,collision})=>{
   const {mountEmailInput}=await import('/dist/index.js');
   const outer=document.createElement('div');document.body.append(outer);
   const tree=mode==='document'?outer:outer.attachShadow({mode});
   const other=document.createElement('div');document.body.append(other);const foreign=mode==='document'?other.attachShadow({mode:'closed'}):other;
   const authored=document.createElement('datalist'),authoredOption=document.createElement('option');authored.id=collision==='same-root'?'palm-ui-email-domains-1':'caller-email-list';authoredOption.value='pat@guest.example';authored.append(authoredOption);tree.append(authored);
   const extra=collision==='other-root'?document.createElement('datalist'):null;if(extra){extra.id='palm-ui-email-domains-1';foreign.append(extra);}
   const form=document.createElement('form'),input=document.createElement('input');input.type=type;input.name='address';input.setAttribute('list',authored.id);form.append(input);tree.append(form);
   const bare=input.list===authored;
   const changes=[],binding=mountEmailInput({input,domains:['gmail.example','gmx.example'],onChange:s=>changes.push(s.value)});
   const generated=input.nextElementSibling;
   input.focus();
   window.emailIdProbe={outer,other,tree,form,input,authored,authoredOption,extra,bare,binding,generated,changes};
  },{mode,type,collision});
  try{
   await page.keyboard.type('pat@g');
   const result=await page.evaluate(()=>{
    const {input,authored,generated,binding,form,bare}=window.emailIdProbe,tree=input.getRootNode(),id=input.getAttribute('list');
    return {bare,id,owned:generated?.tagName==='DATALIST'&&generated!==authored,associated:input.list===generated&&tree.getElementById(id)===generated,unique:[...tree.querySelectorAll('[id]')].filter(el=>el.id===id).length===1,options:[...generated.options].map(el=>el.value),value:binding.getSnapshot().value,payload:new FormData(form).get('address')};
   });
   expect(result).toEqual({bare:true,id:collision==='same-root'?'palm-ui-email-domains-2':'palm-ui-email-domains-1',owned:true,associated:true,unique:true,options:['pat@gmail.example','pat@gmx.example'],value:'pat@g',payload:'pat@g'});
   const restored=await page.evaluate(()=>{
    const {input,authored,authoredOption,generated,extra,binding}=window.emailIdProbe;
    binding.destroy();binding.destroy();
    return {associated:input.list===authored&&input.getAttribute('list')===authored.id,removed:!generated.isConnected,caller:authored.isConnected&&authored.options.length===1&&authored.options[0]===authoredOption&&authoredOption.value==='pat@guest.example',foreign:!extra||extra.isConnected&&extra.id==='palm-ui-email-domains-1'};
   });
   expect(restored).toEqual({associated:true,removed:true,caller:true,foreign:true});
  }finally{await page.evaluate(()=>{const {binding,outer,other}=window.emailIdProbe;binding.destroy();outer.remove();other.remove();delete window.emailIdProbe;});}
 });
}
