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
export function createPasswordAssessment():PasswordAssessment{
  const store=createStore<PasswordStrengthState>(idle);
  let request:AbortController|undefined,timer:ReturnType<typeof setTimeout>|undefined,disposed=false;
  let previousEstimator:PasswordStrengthEstimator|undefined,previousDelay:number|undefined,previousInputs:readonly string[]=[];
  function cancel(){if(timer!==undefined)clearTimeout(timer);timer=undefined;const old=request;request=undefined;old?.abort();}
  function publish(state:PasswordStrengthState){if(!disposed)store.setSnapshot(Object.freeze(state));}
  function clear(){if(disposed)return;cancel();previousEstimator=undefined;previousDelay=undefined;previousInputs=[];publish(idle);}
  function evaluate(password:string,options:PasswordAssessmentOptions){
    if(disposed)return;
    cancel();
    if(options.enabled===false||!password){clear();return;}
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
        const score=await estimator(password,{signal:token.signal,userInputs});
        if(!current())return;
        if(!Number.isInteger(score)||score<0||score>4)throw new RangeError('Invalid password strength score');
        publish({status:'ready',score:score as PasswordStrengthScore});
      }catch{if(current())publish({status:'error',score:null});}
      finally{if(request===token)request=undefined;}
    };
    if(delay)timer=setTimeout(()=>{void run();},delay);else void run();
  }
  return {getSnapshot:store.getSnapshot,subscribe:store.subscribe,evaluate,clear,destroy(){if(disposed)return;disposed=true;cancel();previousInputs=[];previousEstimator=undefined;store.destroy();}};
}
