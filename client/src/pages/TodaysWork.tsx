import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { useCurrentShift } from '../hooks';
import { fetchTodayWork } from '../services/api';
import { DRAFT_EVENT, readDrafts, removeDraft, type DraftRecord } from '../services/drafts';
import Card, { CardHeader } from '../components/ui/Card';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import type { AppPage } from '@pump/shared';
const preferenceNames=['payment-machine','payment-mode','payment-person','ledger-mode'];
export default function TodaysWork(){
  const {user,hasPageAccess}=useAuth();const {data:current}=useCurrentShift();
  const {data,error,isFetching,refetch}=useQuery({queryKey:['today-work',current?.shiftDate,current?.shiftName],queryFn:fetchTodayWork,refetchInterval:60000});
  const [drafts,setDrafts]=useState<DraftRecord[]>([]);const [inspect,setInspect]=useState<DraftRecord|null>(null);
  useEffect(()=>{const update=()=>setDrafts(user?readDrafts(user.id):[]);update();window.addEventListener(DRAFT_EVENT,update);window.addEventListener('storage',update);return()=>{window.removeEventListener(DRAFT_EVENT,update);window.removeEventListener('storage',update);};},[user?.id]);
  const allowed=(draft:DraftRecord)=>{const page=draft.page.split('?')[0].slice(1);return hasPageAccess((page==='fuel-rates'?'fuel-rates':page==='iocl'?'iocl':page==='products'?'products':page==='expenses'?'expenses':page==='contractors'?'contractors':'payments') as AppPage);};
  const workDrafts=drafts.filter(draft=>allowed(draft)&&!preferenceNames.includes(draft.name));
  const groups=Object.values(workDrafts.reduce<Record<string,DraftRecord[]>>((result,record)=>{(result[`${record.page}:${record.scope}`]??=[]).push(record);return result;},{}));
  const pendingBatches=workDrafts.filter(record=>record.name==='payments-batch'&&Array.isArray(record.value)&&record.value.length>0);
  const batchReadings=workDrafts.filter(record=>record.name==='nozzle-batch'&&Object.keys((record.value as {readings?:object})?.readings??{}).length>0);
  return <div className="space-y-6">
    <Card><CardHeader title={`Today’s Work${user?.name?` · ${user.name}`:''}`} subtitle="Complete the remaining daily tasks, then review your shift" action={<Button variant="secondary" onClick={()=>refetch()} disabled={isFetching}>Refresh tasks</Button>}/><p className="font-semibold text-brand-800">{data?.shift.shiftDate??current?.shiftDate??'…'} · {data?.shift.shiftName??current?.shiftName??'…'} shift</p>{error&&<p role="alert" className="text-red-700 mt-3">{(error as Error).message}</p>}</Card>
    <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
      {hasPageAccess('iocl')&&<Task count={data?.missingReadings.length} title="Nozzles awaiting readings" to="/iocl?tab=batch" action="Enter batch readings"/>}
      {hasPageAccess('fuel-rates')&&<Task count={data?.missingRates.length} title="Fuels without an effective rate" to="/fuel-rates" action="Set fuel rates"/>}
      {hasPageAccess('payments')&&<Task count={pendingBatches.reduce((sum,draft)=>sum+(draft.value as unknown[]).length,0)} title="Unsaved payment entries" to="/payments" action="Review payment batch"/>}
      {hasPageAccess('reports')&&<Task count={data?.reviews.length} title="Shifts awaiting review" to="/reports?tab=reconciliation" action="Review a shift"/>}
    </div>
    {hasPageAccess('iocl')&&!!data?.missingReadings.length&&<Card><CardHeader title="Readings Still Needed"/><div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">{data.missingReadings.map(row=><Link className="rounded-lg border p-3 hover:bg-brand-50" key={row.nozzle} to={`/iocl?tab=batch&find=${encodeURIComponent(row.nozzle)}`}><p className="font-semibold">{row.nozzle} · Machine {row.machine??'—'}</p><p className="text-sm text-ink-500">{row.fuel} · {row.tank}</p></Link>)}</div></Card>}
    {hasPageAccess('fuel-rates')&&!!data?.missingRates.length&&<Card><CardHeader title="Fuel Rates to Set"/><p className="text-sm mb-4">{data.missingRates.join(' · ')}</p><Link className="btn-primary" to="/fuel-rates">Set Missing Rates</Link></Card>}
    {hasPageAccess('reports')&&!!data?.reviews.length&&<Card><CardHeader title="Shift Reviews" subtitle="Active and recorded shifts from the last seven operational dates"/><div className="space-y-2">{data.reviews.map(review=><Link className="flex flex-wrap justify-between gap-3 rounded-lg border p-3 hover:bg-brand-50" key={`${review.date}-${review.shift}`} to={`/reports?tab=reconciliation&date=${review.date}&shift=${review.shift}`}><span>{review.date} · {review.shift} shift</span><span className={review.status==='needs_review'?'badge-amber':'badge-blue'}>{review.status==='needs_review'?'Changed after closure':'Awaiting review'}</span></Link>)}</div></Card>}
    <Card><CardHeader title="Saved Drafts" subtitle={`Saved on this device · ${pendingBatches.length+batchReadings.length} unfinished batch(es)`}/>{!groups.length?<p className="text-sm text-ink-500">No unfinished forms saved.</p>:<div className="space-y-3">{groups.map(group=>{
      const draft=group.find(record=>record.name==='ledger-entry'||record.name==='payments-batch')??group[0];const recoverable=draft.scope==='master'||draft.scope===`${current?.shiftDate}:${current?.shiftName}`;
      return <div key={`${draft.page}:${draft.scope}`} className="flex flex-wrap justify-between items-center gap-3 rounded-lg border p-3"><div><p className="font-semibold">{draft.label}</p><p className="text-xs text-ink-500">{draft.scope==='master'?'Master entry':draft.scope.replace(':',' · ')} · {new Date(draft.savedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</p>{!recoverable&&<p className="text-xs text-amber-800 mt-1">Saved for another shift. View the values before re-entering them for the current shift.</p>}</div><div className="flex gap-2">{recoverable&&<Link className="btn-primary" to={draft.page}>Resume</Link>}<Button variant="secondary" onClick={()=>setInspect({...draft,value:Object.fromEntries(group.map(record=>[record.label,record.value]))})}>View saved values</Button><Button variant="ghost" onClick={()=>{group.forEach(record=>removeDraft(record.key));}}>Discard draft</Button></div></div>;
    })}</div>}</Card>
    <Modal open={!!inspect} title="Saved Draft Values" size="lg" onClose={()=>setInspect(null)}>{inspect&&<><p className="text-sm mb-4">{inspect.label} · {inspect.scope.replace(':',' · ')}</p><DraftValues value={inspect.value}/></>}</Modal>
  </div>;
}
function Task({count,title,to,action}:{count:number|undefined;title:string;to:string;action:string}){return <Card><p className="text-sm text-ink-500">{title}</p><p className="text-3xl font-bold my-3">{count??'…'}</p><Link className="text-sm font-semibold text-brand-700 underline" to={to}>{action} →</Link></Card>;}

function DraftValues({value}:{value:unknown}){
  if(value===null||typeof value!=='object')return <span>{String(value??'—')}</span>;
  return <dl className="space-y-3 rounded-lg bg-ink-50 p-3 text-sm">{Object.entries(value).filter(([key])=>key!=='requestId').map(([key,item])=><div key={key}><dt className="font-semibold capitalize">{Array.isArray(value)?`Entry ${Number(key)+1}`:key.replace(/_/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2')}</dt><dd className="break-words mt-1"><DraftValues value={item}/></dd></div>)}</dl>;
}
