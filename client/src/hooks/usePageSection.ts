import { useSearchParams } from 'react-router-dom';
export default function usePageSection(fallback:string):[string,(section:string)=>void] {
  const [params,setParams]=useSearchParams();
  return [params.get('tab') || fallback,section=>setParams(current=>{const next=new URLSearchParams(current);next.set('tab',section);return next;},{replace:true})];
}
