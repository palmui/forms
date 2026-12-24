import {test,expect} from './coverage-fixture.mjs';

test.beforeEach(async({page})=>{await page.goto('/tests/browser/otp-field.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});

for(const timing of ['during','after','before','unchanged','hint-only','explicit-during','explicit-after','explicit-same','canceled','destroy','newer-edit']){
 test('OTP reset and slot rebuild: '+timing,async({page})=>{
  const result=await page.evaluate(async timing=>{
   const {field,events,complete}=window.api,form=document.querySelector('#form'),keep=document.querySelector('#keep');
   let resets=0;form.addEventListener('reset',()=>resets++);
   field.update({value:'2345'});
   switch(timing){
    case 'during':form.addEventListener('reset',()=>field.update({length:6}),{once:true});form.reset();break;
    case 'after':form.reset();field.update({length:6});break;
    case 'before':field.update({length:6});form.reset();break;
    case 'unchanged':form.reset();break;
    case 'hint-only':form.reset();field.update({hint:'New hint'});break;
    case 'explicit-during':form.addEventListener('reset',()=>field.update({length:6,value:'9876'}),{once:true});form.reset();break;
    case 'explicit-after':form.reset();field.update({length:6,value:'9876'});break;
    case 'explicit-same':form.reset();field.update({length:6,value:'2345'});break;
    case 'canceled':form.addEventListener('reset',e=>{field.update({length:6});e.preventDefault();},{once:true});form.reset();break;
    case 'destroy':form.reset();field.destroy();field.destroy();break;
    case 'newer-edit':{
     form.reset();field.update({length:6});
     const first=field.inputs[0];first.value='9';first.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:'9'}));break;
    }
   }
   await new Promise(resolve=>setTimeout(resolve,35));
   return {resets,value:field.element.isConnected?field.value:null,slots:field.inputs.map(el=>el.value),payload:new FormData(form).get('code'),events,complete,keep:keep.isConnected&&keep.textContent==='Keep'};
  },timing);
  const six=timing!=='unchanged'&&timing!=='hint-only',value=timing==='destroy'?null:timing.startsWith('explicit-')&&timing!=='explicit-same'?'9876':timing==='canceled'||timing==='explicit-same'?'2345':timing==='newer-edit'?'9345':'1';
  const slots=value===null?[]:Array.from({length:six?6:4},(_,i)=>value[i]??'');
  expect(result).toEqual({resets:1,value,slots,payload:value,events:value==='1'?['1']:timing==='newer-edit'?['9345']:[],complete:[],keep:true});
 });
}

for(const mode of ['document','open','closed']){
 test('OTP rebuild preserves logical keyboard focus in '+mode,async({page})=>{
  await page.evaluate(async mode=>{
   const {mountOtpField}=await import('/dist/index.js');
   const outer=document.createElement('div'),form=document.createElement('form'),host=document.createElement('div'),outside=document.createElement('button');
   outside.type='button';outside.textContent='Other control';document.body.append(outer);const tree=mode==='document'?outer:outer.attachShadow({mode});tree.append(form,outside);form.append(host);
   const events=[],complete=[],field=mountOtpField(host,{name:'moved-code',length:4,value:'12',onChange:v=>events.push(v),onComplete:v=>complete.push(v)});
   field.focus(2);window.otpFocus={outer,form,host,outside,field,events,complete};
  },mode);
  const read=()=>page.evaluate(()=>{const {field,form,events,complete,outside}=window.otpFocus;return {value:field.value,focus:field.inputs.findIndex(el=>el.matches(':focus')),slots:field.inputs.map(el=>el.value),payload:new FormData(form).get('moved-code'),events,complete,outside:outside.matches(':focus')};});
  try{
   expect(await read()).toEqual({value:'12',focus:2,slots:['1','2','',''],payload:'12',events:[],complete:[],outside:false});
   await page.evaluate(()=>window.otpFocus.field.update({length:6}));
   expect(await read()).toEqual({value:'12',focus:2,slots:['1','2','','','',''],payload:'12',events:[],complete:[],outside:false});
   await page.keyboard.type('3');
   expect(await read()).toEqual({value:'123',focus:3,slots:['1','2','3','','',''],payload:'123',events:['123'],complete:[],outside:false});
   await page.evaluate(()=>{const {outside,field}=window.otpFocus;outside.focus();field.update({length:5});});
   expect(await read()).toEqual({value:'123',focus:-1,slots:['1','2','3','',''],payload:'123',events:['123'],complete:[],outside:true});
   await page.evaluate(()=>{const {field}=window.otpFocus;field.focus(2);field.update({length:4,disabled:true});});
   expect(await read()).toEqual({value:'123',focus:-1,slots:['1','2','3',''],payload:null,events:['123'],complete:[],outside:false});
  }finally{await page.evaluate(()=>{window.otpFocus.field.destroy();window.otpFocus.outer.remove();delete window.otpFocus;});}
 });
}

test('OTP reset cannot cross a form owner change during a structural update',async({page})=>{
 const result=await page.evaluate(async()=>{
  const {field,events,complete}=window.api,original=document.querySelector('#form'),next=document.createElement('form');next.id='new-otp-owner';document.body.append(next);
  const tick=()=>new Promise(resolve=>setTimeout(resolve,35));
  const read=()=>({value:field.value,slots:field.inputs.map(el=>el.value),owner:field.inputs.every(el=>el.form===next),old:new FormData(original).get('code'),payload:new FormData(next).get('code'),events:[...events],complete:[...complete]});
  try{
   field.update({value:'2345'});
   original.addEventListener('reset',()=>field.update({length:6,form:next.id}),{once:true});
   original.reset();await tick();const retired=read();
   next.reset();await tick();return {retired,current:read()};
  }finally{field.destroy();next.remove();}
 });
 expect(result).toEqual({retired:{value:'2345',slots:['2','3','4','5','',''],owner:true,old:null,payload:'2345',events:[],complete:[]},current:{value:'1',slots:['1','','','','',''],owner:true,old:null,payload:'1',events:['1'],complete:[]}});
});
