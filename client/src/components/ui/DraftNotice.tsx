import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { DRAFT_EVENT, DRAFT_STORAGE_ERROR, readDrafts } from '../../services/drafts';
export default function DraftNotice() {
  const {user}=useAuth();const {pathname}=useLocation();const [count,setCount]=useState(0);const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const refresh=()=>setCount(user?readDrafts(user.id).filter(record=>record.page.split('?')[0]===pathname).length:0);
    const failure=()=>setFailed(true);
    window.addEventListener(DRAFT_STORAGE_ERROR,failure);
    refresh();window.addEventListener(DRAFT_EVENT,refresh);window.addEventListener('storage',refresh);
    return()=>{window.removeEventListener(DRAFT_STORAGE_ERROR,failure);window.removeEventListener(DRAFT_EVENT,refresh);window.removeEventListener('storage',refresh);};
  },[user?.id,pathname]);
  if(failed)return <p role="alert" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">This browser could not save your draft. Keep this page open until you save the entry.</p>;
  return count?<p className="mb-4 rounded-lg border border-brand-200 bg-brand-50 p-3 text-sm text-brand-800" role="status">Unfinished entries are saved on this device and restored when you return. Review saved drafts in Today’s Work.</p>:null;
}
