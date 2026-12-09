import test from 'node:test';
import assert from 'node:assert/strict';
import {otpLength,otpCharacters,normalizeOtp,editOtp,emailSuggestions,createPasswordAssessment,createPasswordWorkerEstimator} from '../dist/index.js';
const turn=()=>new Promise(resolve=>setImmediate(resolve));
test('OTP normalization preserves Unicode digits, length and slot edit boundaries',()=>{
 assert.equal(otpLength(Infinity),6);assert.equal(otpLength(100),32);
 assert.deepEqual(otpCharacters('１٢۳x-4'),['1','2','3','4']);
 assert.deepEqual(normalizeOtp('a1Ｂ',4,'both'),['a','1','B','']);
 assert.deepEqual(editOtp(['1','','',''],'２3',1),{slots:['1','2','3',''],focusIndex:3,atEnd:false});
 assert.deepEqual(editOtp(['','','',''],'12345',2),{slots:['1','2','3','4'],focusIndex:3,atEnd:true});
 assert.equal(editOtp([''], 'x',0),null);assert.equal(editOtp([''],'1',3),null);
});
test('email suggestions preserve local-part and deduplicate normalized domains',()=>{
 assert.deepEqual(emailSuggestions('Case+tag@EX',['example.com','EXAMPLE.com','@exchange.com','example.net']),[
 {domain:'example.com',address:'Case+tag@example.com'},{domain:'exchange.com',address:'Case+tag@exchange.com'},{domain:'example.net',address:'Case+tag@example.net'}]);
 assert.deepEqual(emailSuggestions('bad@@ex',['example.com']),[]);
 assert.deepEqual(emailSuggestions('x@example.com',['example.com']),[]);
});
test('password assessment aborts stale work and only publishes the current ready result',async()=>{
 const c=createPasswordAssessment(),seen=[],jobs=[];
 const estimator=(value,ctx)=>new Promise(resolve=>jobs.push({value,signal:ctx.signal,resolve}));
 const stop=c.subscribe(()=>seen.push(c.getSnapshot()));
 try{
  c.evaluate('old',{estimator});c.evaluate('new',{estimator});
  assert.deepEqual(jobs.map(job=>job.value),['old','new']);
  assert.equal(jobs[0].signal.aborted,true);assert.equal(jobs[1].signal.aborted,false);
  assert.deepEqual(c.getSnapshot(),{status:'pending',score:null});
  jobs[0].resolve(1);await turn();
  assert.deepEqual(c.getSnapshot(),{status:'pending',score:null});
  assert.deepEqual(seen.filter(state=>state.status==='ready'),[]);
  jobs[1].resolve(4);await turn();
  assert.deepEqual(c.getSnapshot(),{status:'ready',score:4});
  assert.deepEqual(seen.filter(state=>state.status==='ready'),[{status:'ready',score:4}]);
  assert.ok(seen.length>0);
  for(const state of seen){assert.ok(Object.isFrozen(state));assert.deepEqual(Object.keys(state).sort(),['score','status']);}
  c.clear();assert.deepEqual(c.getSnapshot(),{status:'idle',score:null});
 }finally{stop();c.destroy();}
});
test('password debounce, invalid scores and disposal are deterministic',async()=>{
 const c=createPasswordAssessment();let calls=0;
 try{
  const delayed=()=>{calls++;return 1};
  c.evaluate('one',{estimator:delayed,debounce:20});
  assert.equal(calls,0);assert.deepEqual(c.getSnapshot(),{status:'pending',score:null});
  c.clear();
  await new Promise(resolve=>setTimeout(resolve,30));assert.equal(calls,0);
  assert.deepEqual(c.getSnapshot(),{status:'idle',score:null});
  let entered;const started=new Promise(resolve=>{entered=resolve;});
  c.evaluate('two',{estimator:()=>{entered();return delayed()},debounce:20});
  assert.equal(calls,0);
  await started;await turn();assert.equal(calls,1);
  assert.deepEqual(c.getSnapshot(),{status:'ready',score:1});
  for(const invalid of [-1,5,NaN,Infinity,2.5]){
   c.evaluate('invalid',{estimator:()=>invalid});await turn();assert.deepEqual(c.getSnapshot(),{status:'error',score:null});
  }
  c.destroy();c.destroy();c.evaluate('three',{estimator:delayed});assert.equal(calls,1);
 }finally{c.destroy();}
});
test('worker transport handles cancellation, latest queued job and teardown',async()=>{
 const sent=[];let terminated=0;
 const worker={postMessage:message=>sent.push(message),terminate:()=>terminated++};
 const estimator=createPasswordWorkerEstimator(()=>worker);
 const old=new AbortController(),latest=new AbortController();
 const first=estimator.estimate('first',{signal:old.signal,userInputs:[],generation:1});
 old.abort();await assert.rejects(first,{name:'AbortError'});
 const next=estimator.estimate('latest',{signal:latest.signal,userInputs:[],generation:2});
 assert.equal(sent.length,1);worker.onmessage({data:{id:sent[0].id,score:1}});
 assert.equal(sent.length,2);worker.onmessage({data:{id:sent[1].id,score:4}});
 assert.equal(await next,4);estimator.dispose();assert.equal(terminated,1);
});

test('password abort callbacks may start a newer estimate without stale overwrite',async()=>{
 const assessment=createPasswordAssessment();let newest=0,stale=0;
 assessment.evaluate('initial',{estimator:(_,ctx)=>{ctx.signal.addEventListener('abort',()=>assessment.evaluate('newest',{estimator:()=>{newest++;return 4}}));return new Promise(()=>{});}});
 assessment.evaluate('obsolete',{estimator:()=>{stale++;return 1}});
 await turn();assert.equal(newest,1);assert.equal(stale,0);assert.deepEqual(assessment.getSnapshot(),{status:'ready',score:4});
 assessment.destroy();
});
test('password clear does not cancel a newer reentrant estimate; observer errors do not strand pending state',async()=>{
 const errors=[],assessment=createPasswordAssessment(error=>errors.push(error));
 assessment.subscribe(()=>{throw new Error('render failed')});
 assessment.evaluate('old',{estimator:(_,ctx)=>{ctx.signal.addEventListener('abort',()=>assessment.evaluate('new',{estimator:()=>3}));return new Promise(()=>{});}});
 assessment.clear();await turn();assert.deepEqual(assessment.getSnapshot(),{status:'ready',score:3});assert.ok(errors.length>=2);
 assessment.destroy();
});

test('retired password workers cannot reject newer jobs or report idle responses',async()=>{
 const workers=[],updates=[];
 const estimator=createPasswordWorkerEstimator(()=>{
   const sent=[],worker={sent,terminated:0,postMessage(message){sent.push(message)},terminate(){this.terminated++}};
   workers.push(worker);return worker;
 },(score,generation)=>updates.push([score,generation]));
 const context=generation=>({signal:new AbortController().signal,userInputs:[],generation});
 const first=estimator.estimate('first',context(1)),old=workers[0];
 const staleMessage=old.onmessage,staleError=old.onerror,staleDecodeError=old.onmessageerror;
 old.onerror({preventDefault(){}});
 await assert.rejects(first,/worker unavailable/);
 assert.equal(old.terminated,1);
 assert.equal(old.onmessage,null);assert.equal(old.onerror,null);assert.equal(old.onmessageerror,null);
 const second=estimator.estimate('second',context(2)),live=workers[1];
 staleError({preventDefault(){throw Error('obsolete error was processed')}});
 staleDecodeError();
 staleMessage({data:{id:live.sent[0].id,score:0}});
 assert.equal(live.terminated,0);
 live.onmessage({data:{id:live.sent[0].id,score:4}});
 assert.equal(await second,4);
 assert.doesNotThrow(()=>live.onmessage({data:{score:1}}));
 assert.deepEqual(updates,[]);
 estimator.dispose();estimator.dispose();
 assert.equal(live.terminated,1);
 assert.equal(live.onmessage,null);assert.equal(live.onerror,null);assert.equal(live.onmessageerror,null);
});


test('OTP IME commits once for both input/compositionend orderings and retires canceled input',async()=>{
 const {createOtpComposition}=await import('../dist/otp.js');
 const c=createOtpComposition(),event=(inputType,isComposing=false)=>({inputType,isComposing});
 c.begin(0);
 assert.equal(c.input(0,event('insertCompositionText',true)),'ignore');
 assert.equal(c.input(0,event('insertCompositionText')),'ignore');
 assert.equal(c.end(0),true);
 assert.equal(c.input(0,event('insertCompositionText')),'restore');
 assert.equal(c.input(0,event('insertText')),'edit');
 c.begin(1);c.end(1);
 assert.equal(c.input(0,event('insertText')),'edit');
 assert.equal(c.input(1,event('insertFromComposition')),'restore');
 c.begin(2);c.cancel();
 assert.equal(c.end(2),false);
 assert.equal(c.input(2,event('insertCompositionText')),'restore');
 c.begin(3);c.end(3);c.begin(3);
 assert.equal(c.input(3,event('insertCompositionText',true)),'ignore');
 assert.equal(c.end(3),true);
 assert.equal(c.input(3,event('insertText')),'edit');
 assert.equal(c.input(3,event('insertCompositionText')),'edit');
});

test('password assessment retains scores only for identical evaluation configuration',async()=>{
 const assessment=createPasswordAssessment(),jobs=[];
 const estimator=(value,context)=>new Promise(resolve=>jobs.push({value,context,resolve}));
 const config={estimator,userInputs:['fixture-account']};
 try{
  assessment.evaluate('first',config);jobs[0].resolve(3);await turn();
  assert.deepEqual(assessment.getSnapshot(),{status:'ready',score:3});
  assessment.evaluate('second',{...config,userInputs:['fixture-account']});
  assert.deepEqual(assessment.getSnapshot(),{status:'pending',score:3});
  assessment.evaluate('third',{...config,userInputs:['other-account']});
  assert.equal(jobs[1].context.signal.aborted,true);
  assert.deepEqual(assessment.getSnapshot(),{status:'pending',score:null});
  assert.deepEqual(jobs[2].context.userInputs,['other-account']);
  jobs[1].resolve(4);await turn();assert.deepEqual(assessment.getSnapshot(),{status:'pending',score:null});
  jobs[2].resolve(2);await turn();assert.deepEqual(assessment.getSnapshot(),{status:'ready',score:2});
 }finally{assessment.destroy();}
});
