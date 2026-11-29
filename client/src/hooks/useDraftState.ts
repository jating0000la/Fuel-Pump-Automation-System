import { useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCurrentShift } from './index';
import { draftKey, notifyDrafts, parseDraft, DRAFT_STORAGE_ERROR, type DraftRecord } from '../services/drafts';
interface Options {label:string;page:string;scope?:'shift'|'master';}
export default function useDraftState<T>(name:string,initial:T,options:Options):[T,Dispatch<SetStateAction<T>>] {
  const {user}=useAuth();const {data:shift}=useCurrentShift();
  const scope=options.scope==='master'?'master':shift?`${shift.shiftDate}:${shift.shiftName}`:'';
  const key=user&&scope?draftKey(user.id,name,scope):'';
  const baseline=useRef(initial);const lastWritten=useRef('');
  const [state,setState]=useState<{key:string;value:T}>({key:'',value:initial});
  const [storageError,setStorageError]=useState(false);
  if(key!==state.key) {
    let value=initial;
    if(key&&user){try{const stored=parseDraft<T>(localStorage.getItem(key),key,user.id);if(stored&&sameShape(stored.value,initial))value=stored.value;}catch{/* Keep the form usable if storage is unavailable. */}}
    baseline.current=initial;lastWritten.current='';setState({key,value});
  }
  useLayoutEffect(()=>{
    if(!state.key||state.key!==key||!user)return;
    const serialized=JSON.stringify(state.value);
    if(serialized===lastWritten.current)return;
    lastWritten.current=serialized;
    try {
      if(serialized===JSON.stringify(baseline.current))localStorage.removeItem(key);
      else {
        const record:DraftRecord<T>={version:1,key,userId:user.id,name,label:options.label,page:options.page,scope,savedAt:new Date().toISOString(),value:state.value};
        localStorage.setItem(key,JSON.stringify(record));
      }
      if(storageError)setStorageError(false);notifyDrafts();
    }catch{setStorageError(true);window.dispatchEvent(new Event(DRAFT_STORAGE_ERROR));}
  },[state,key,user?.id,name,scope,options.label,options.page,storageError]);
  // Layout effects persist committed changes before another navigation can paint.
  const setter:Dispatch<SetStateAction<T>>=update=>setState(current=>({...current,value:typeof update==='function'?(update as (value:T)=>T)(current.value):update}));
  return [state.key===key?state.value:initial,setter];
}
function sameShape(value:unknown,initial:unknown):boolean {
  if(Array.isArray(initial))return Array.isArray(value);
  if(initial===null)return value===null;
  if(typeof initial==='object')return Boolean(value)&&!Array.isArray(value)&&typeof value==='object'&&Object.entries(initial).every(([key,item])=>key in (value as object)&&sameShape((value as Record<string,unknown>)[key],item));
  return typeof value===typeof initial;
}
