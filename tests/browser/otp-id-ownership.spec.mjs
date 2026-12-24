import {test,expect} from './coverage-fixture.mjs';

for(const mode of ['document','open','closed'])for(const collision of ['all','label','hint','error','first-slot','future-slot','clean','explicit','other-root']){
 test('OTP owns its complete generated namespace in '+mode+'/'+collision,async({page,browserName})=>{
  await page.goto('/tests/browser/id-ownership.html');
  await page.evaluate(async({mode,collision})=>{
   const {mountOtpField}=await import('/dist/index.js');
   const outer=document.createElement('div');document.body.append(outer);
   const tree=mode==='document'?outer:outer.attachShadow({mode});
   const form=document.createElement('form'),host=document.createElement('div'),keep=document.createElement('span');keep.textContent='Keep';host.append(keep);
   const other=document.createElement('div');document.body.append(other);
   const foreign=mode==='document'?other.attachShadow({mode:'closed'}):other;
   const suffixes=collision==='all'||collision==='explicit'||collision==='other-root'?['label','hint','error']:collision==='first-slot'?['0']:collision==='future-slot'?['31']:collision==='clean'?[]:[collision];
   const callers=suffixes.map(suffix=>{const el=document.createElement('span');el.id='palm-otp-1-'+suffix;el.textContent='Unrelated '+suffix;(collision==='other-root'?foreign:tree).append(el);return el;});
   tree.append(form);form.append(host);
   const field=mountOtpField(host,{...(collision==='explicit'?{id:'chosen-otp'}:{}),label:'One-time code',hint:'Enter four digits',length:4,slotLabel:'Digit {index}/{length}',name:'code',value:'12'});
   const read=()=>{
    const root=field.element.getRootNode(),byId=id=>root.getElementById(id),count=id=>[...root.querySelectorAll('[id]')].filter(el=>el.id===id).length;
    const label=field.element.querySelector('label'),message=field.element.querySelector('.palm-ui-field__hint,.palm-ui-field__error'),prefix=field.inputs[0].id.slice(0,-2);
    return {prefix,group:field.element.getAttribute('aria-labelledby')===label.id&&byId(label.id)===label&&count(label.id)===1,labelControl:label.control===field.inputs[0],label:label.textContent,slots:field.inputs.map((input,i)=>({id:input.id===prefix+'-'+i&&byId(input.id)===input&&count(input.id)===1,description:message?input.getAttribute('aria-describedby')===message.id&&byId(message.id)===message&&count(message.id)===1:!input.hasAttribute('aria-describedby'),invalid:input.getAttribute('aria-invalid')})),message:message?.textContent??null,value:field.value,payload:new FormData(form).get('code')};
   };
   window.otpIdProbe={field,read,callers,keep,host,outer,other};
  },{mode,collision});
  const read=()=>page.evaluate(()=>window.otpIdProbe.read());
  const prefix=collision==='explicit'?'chosen-otp':['clean','other-root'].includes(collision)?'palm-otp-1':'palm-otp-2';
  const state=(length,message,invalid)=>({prefix,group:true,labelControl:true,label:'One-time code',slots:Array.from({length},()=>({id:true,description:true,invalid})),message,value:'12',payload:'12'});
  async function checkAX(length,description){
   if(browserName!=='chromium'||!['all','future-slot'].includes(collision))return;
   const session=await page.context().newCDPSession(page);
   try{
    const objects=[['window.otpIdProbe.field.element','One-time code',undefined],...Array.from({length},(_,i)=>[`window.otpIdProbe.field.inputs[${i}]`,`One-time code: Digit ${i+1}/${length}`,description])];
    for(const [expression,name,desc] of objects){
     const result=await session.send('Runtime.evaluate',{expression});
     const objectId=result.result.objectId;
     const {nodes}=await session.send('Accessibility.getPartialAXTree',{objectId,fetchRelatives:false});
     expect(nodes[0].name?.value).toBe(name);
     if(desc!==undefined)expect(nodes[0].description?.value).toBe(desc);
     await session.send('Runtime.releaseObject',{objectId});
    }
   }finally{await session.detach();}
  }
  try{
   expect(await read()).toEqual(state(4,'Enter four digits',null));
   await checkAX(4,'Enter four digits');
   const length=collision==='future-slot'?32:4;
   await page.evaluate(length=>window.otpIdProbe.field.update({length,error:'Code expired'}),length);
   expect(await read()).toEqual(state(length,'Code expired','true'));
   await checkAX(length,'Code expired');
   await page.evaluate(()=>window.otpIdProbe.field.update({error:undefined,hint:undefined}));
   expect(await read()).toEqual(state(length,null,null));
   const destroyed=await page.evaluate(()=>{const {field,callers,keep,host}=window.otpIdProbe;const before=callers.map(el=>[el.id,el.textContent]);field.destroy();field.destroy();return {ownRemoved:!field.element.isConnected&&host.children.length===1&&host.firstChild===keep,callers:callers.every((el,i)=>el.isConnected&&el.id===before[i][0]&&el.textContent===before[i][1])};});
   expect(destroyed).toEqual({ownRemoved:true,callers:true});
  }finally{await page.evaluate(()=>{const {field,outer,other}=window.otpIdProbe;field.destroy();outer.remove();other.remove();delete window.otpIdProbe;});}
 });
}
