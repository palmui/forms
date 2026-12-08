import {createStore,type ReadableStore} from '@palmui/core';
import type {PasswordStrengthEstimator,PasswordStrengthScore,PasswordStrengthState} from './password.types.js';
export interface PasswordAssessmentOptions {enabled?:boolean|undefined;debounce?:number|undefined;userInputs?:readonly string[]|undefined;estimator:PasswordStrengthEstimator}
export interface PasswordAssessment extends ReadableStore<PasswordStrengthState>{
  evaluate(password:string,options:PasswordAssessmentOptions):void;
  clear():void;
  destroy():void;
}
const idle:PasswordStrengthState=Object.freeze({status:'idle',score:null});
/** Owns cancellation, debounce, generation checks and snapshots; never exposes password text. */
export function createPasswordAssessment(onObserverError?:(error:unknown)=>void):PasswordAssessment{
  const store=createStore<PasswordStrengthState>(idle);
  let request:AbortController|undefined,timer:ReturnType<typeof setTimeout>|undefined,disposed=false,generation=0;
  let previousEstimator:PasswordStrengthEstimator|undefined,previousDelay:number|undefined,previousInputs:readonly string[]=[];
  const aborted=Symbol('aborted');
  function cancel(){const version=++generation;if(timer!==undefined)clearTimeout(timer);timer=undefined;const old=request;request=undefined;old?.abort();return version;}
  function publish(state:PasswordStrengthState){if(!disposed){try{store.setSnapshot(Object.freeze(state));}catch(error){try{onObserverError?.(error);}catch{/* Observers cannot own the request. */}}}}
  function clear(){if(disposed)return;const version=cancel();if(disposed||version!==generation)return;previousEstimator=undefined;previousDelay=undefined;previousInputs=[];publish(idle);}
  function evaluate(password:string,options:PasswordAssessmentOptions){
    if(disposed)return;
    if(options.enabled===false||!password){clear();return;}
    const version=cancel();
    if(disposed||version!==generation)return;
    const estimator=options.estimator,userInputs=[...(options.userInputs??[])];
    const delay=Number.isFinite(options.debounce)?Math.max(0,Math.min(5000,options.debounce!)):0;
    const same=previousEstimator===estimator&&previousDelay===delay&&previousInputs.length===userInputs.length&&previousInputs.every((word,index)=>word===userInputs[index]);
    previousEstimator=estimator;previousDelay=delay;previousInputs=userInputs;
    const token=new AbortController();request=token;
    const current=()=>!disposed&&request===token&&!token.signal.aborted;
    publish({status:'pending',score:same?store.getSnapshot().score:null});
    if(!current())return;
    const run=async()=>{
      timer=undefined;
      if(!current())return;
      try{
        let release=()=>{};
        const cancellation=new Promise<typeof aborted>(resolve=>{const abort=()=>resolve(aborted);token.signal.addEventListener('abort',abort,{once:true});release=()=>token.signal.removeEventListener('abort',abort);if(token.signal.aborted)abort();});
        let score:number|typeof aborted;
        try{score=await Promise.race([estimator(password,{signal:token.signal,userInputs}),cancellation]);}finally{release();}
        if(score===aborted||!current())return;
        if(!Number.isInteger(score)||score<0||score>4)throw new RangeError('Invalid password strength score');
        publish({status:'ready',score:score as PasswordStrengthScore});
      }catch{if(current())publish({status:'error',score:null});}
      finally{if(request===token)request=undefined;}
    };
    if(delay)timer=setTimeout(()=>{void run();},delay);else void run();
  }
  return {getSnapshot:store.getSnapshot,subscribe:store.subscribe,evaluate,clear,destroy(){if(disposed)return;disposed=true;cancel();previousInputs=[];previousEstimator=undefined;store.destroy();}};
}
