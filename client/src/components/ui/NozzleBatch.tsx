import { useSearchParams } from 'react-router-dom';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ShiftName } from '@pump/shared';
import { useCurrentShift } from '../../hooks';
import useDraftState from '../../hooks/useDraftState';
import { fetchNozzleBatchContext, saveNozzleBatch } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import Card, { CardHeader } from './Card';
import Input from './Input';
import Button from './Button';
import SelectControl from './SelectControl';
import ValidatedForm from './ValidatedForm';
import { filterTankMappings, tankMappingOptions, type TankSelection } from '../../../../shared/utils/tankMaster';
interface BatchDraft {requestId:string;date:string;shift:ShiftName;readings:Record<string,{current:string;previous:number}>;}
export default function NozzleBatch() {
  const {data:current}=useCurrentShift();const [draft,setDraft]=useDraftState<BatchDraft>('nozzle-batch',{requestId:'',date:'',shift:'Day',readings:{}},{label:'Batch nozzle readings',page:'/iocl?tab=batch'});
  const [dateOverride,setDateOverride]=useState('');const [shiftOverride,setShiftOverride]=useState<ShiftName|null>(null);
  const date=draft.date||dateOverride||current?.shiftDate||'';const shift=draft.date?draft.shift:shiftOverride||current?.shiftName||'Day';
  const {data,error,isFetching,refetch}=useQuery({queryKey:['iocl','batch-context',date,shift],queryFn:()=>fetchNozzleBatchContext(date,shift),enabled:!!date,refetchOnWindowFocus:false});
  const [params]=useSearchParams();
  const [filter,setFilter]=useState(params.get('find')??'');const [hideRecorded,setHideRecorded]=useState(true);const {notify}=useToast();const qc=useQueryClient();
  const [selection, setSelection] = useState<TankSelection>({});
  const mappings = (data?.rows ?? []).map(row => ({ ...row, machine_no: row.machine }));
  const fuelOptions = tankMappingOptions(mappings).fuels;
  const tankOptions = tankMappingOptions(mappings, { fuel: selection.fuel }).tanks;
  const machineOptions = tankMappingOptions(mappings, { fuel: selection.fuel, tank: selection.tank }).machines;
  const nozzleOptions = tankMappingOptions(mappings, { fuel: selection.fuel, tank: selection.tank, machine_no: selection.machine_no }).nozzles;
  const visibleMappings = filterTankMappings(mappings, selection);
  const entries=Object.entries(draft.readings).filter(([,entry])=>entry.current!=='');
  const totals=entries.reduce((result,[nozzle,entry])=>{const row=data?.rows.find(row=>row.nozzle===nozzle);const litres=Number(entry.current)-entry.previous;return {litres:result.litres+Math.max(0,litres),amount:result.amount+Math.max(0,litres)*(row?.rate??0),unpriced:result.unpriced+(!row?.rate?1:0)};},{litres:0,amount:0,unpriced:0});
  const invalid=entries.filter(([,entry])=>!Number.isFinite(Number(entry.current))||Number(entry.current)<entry.previous);
  const stale=entries.some(([nozzle,entry])=>data?.rows.find(row=>row.nozzle===nozzle)?.previous!==entry.previous);
  const mutation=useMutation({mutationFn:()=>saveNozzleBatch({requestId:draft.requestId,date,shift,entries:entries.map(([nozzle,entry])=>({nozzle,current:Number(entry.current),expectedPrevious:entry.previous}))}),onSuccess:result=>{
    setDraft({requestId:'',date:'',shift:'Day',readings:{}});qc.invalidateQueries({queryKey:['iocl']});qc.invalidateQueries({queryKey:['reports']});qc.invalidateQueries({queryKey:['today-work']});notify(`${result.saved} nozzle reading(s) saved`,'success');
  },onError:(error:Error)=>notify(error.message,'error')});
  function changeReading(nozzle:string,value:string,previous:number){setDraft(old=>{
    const readings={...old.readings};
    if(value==='')delete readings[nozzle];else readings[nozzle]={current:value,previous:old.readings[nozzle]?.previous??previous};
    return Object.keys(readings).length?{...old,requestId:old.requestId||crypto.randomUUID(),date,shift,readings}:{requestId:'',date:'',shift:'Day',readings:{}};
  });}

  function refreshPrevious(){void refetch().then(result=>{if(result.data)setDraft(old=>({...old,readings:Object.fromEntries(Object.entries(old.readings).map(([nozzle,entry])=>[nozzle,{...entry,previous:result.data!.rows.find(row=>row.nozzle===nozzle)?.previous??entry.previous}]))}));});}
  return <Card><CardHeader title="Batch Nozzle Readings" subtitle="Enter current meter values for several nozzles and save them together"/>
    <div className="grid sm:grid-cols-3 gap-4 mb-4"><Input label="Operational date" type="date" value={date} disabled={entries.length>0} onChange={event=>setDateOverride(event.target.value)}/><SelectControl label="Shift" value={shift} disabled={entries.length>0} onChange={event=>setShiftOverride(event.target.value as ShiftName)}><option value="Day">Day · 6 AM–6 PM</option><option value="Night">Night · 6 PM–6 AM</option></SelectControl><Button variant="secondary" disabled={isFetching||mutation.isPending} onClick={refreshPrevious}>Refresh previous readings</Button></div>
    <p className="mb-4 text-sm font-semibold text-brand-800">Recording for {date||'…'} · {shift} shift. Dates and shift stay fixed while this batch has readings.</p>
    {error&&<p role="alert" className="text-red-700 mb-4">{(error as Error).message}</p>}
    {!!invalid.length&&<p role="alert" className="text-red-700 mb-4">Current readings must not be below their previous values: {invalid.map(([nozzle])=>nozzle).join(', ')}.</p>}
    {stale&&<p role="alert" className="bg-amber-50 text-amber-800 p-3 rounded-lg mb-4">Some previous readings have changed. Refresh previous readings and review the calculated quantities before saving.</p>}
    <div className="flex flex-wrap gap-4 items-end mb-4"><Input label="Find machine, nozzle or fuel" type="search" value={filter} onChange={event=>setFilter(event.target.value)}/><label className="flex items-center gap-2 pb-3 text-sm"><input type="checkbox" checked={hideRecorded} onChange={event=>setHideRecorded(event.target.checked)}/>Show nozzles awaiting a reading</label></div>
    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
      <SelectControl label="Fuel" value={selection.fuel ?? ''} onChange={event => setSelection({ fuel: event.target.value })}><option value="">All fuels</option>{fuelOptions.map(value => <option key={value} value={value}>{value}</option>)}</SelectControl>
      <SelectControl label="Tank" value={selection.tank ?? ''} onChange={event => setSelection({ fuel: selection.fuel, tank: event.target.value })}><option value="">All tanks</option>{tankOptions.map(value => <option key={value} value={value}>{value}</option>)}</SelectControl>
      <SelectControl label="Machine" value={selection.machine_no ?? ''} onChange={event => setSelection({ fuel: selection.fuel, tank: selection.tank, machine_no: event.target.value })}><option value="">All machines</option>{machineOptions.map(value => <option key={value} value={value}>Machine {value}</option>)}</SelectControl>
      <SelectControl label="Nozzle" value={selection.nozzle ?? ''} onChange={event => setSelection({ ...selection, nozzle: event.target.value })}><option value="">All nozzles</option>{nozzleOptions.map(value => <option key={value} value={value}>{value}</option>)}</SelectControl>
    </div>
    {Object.values(selection).some(Boolean) && <Button variant="ghost" className="mb-4" onClick={() => setSelection({})}>Clear mapping filters</Button>}
    {!visibleMappings.length && data && <p role="status" className="mb-4 text-ink-500">No active nozzles match these filters.</p>}
    <ValidatedForm error={mutation.error} onSubmit={()=>{if(!entries.length){notify('Enter at least one meter reading','error');return;}if(invalid.length){notify('Correct the highlighted meter values before saving','error');return;}mutation.mutate();}}>
      {isFetching&&!data?<p role="status">Loading nozzles…</p>:<div className="overflow-x-auto"><table className="table-base responsive-table"><thead><tr>{['Machine / Nozzle','Fuel / Tank','Previous','Current reading','Sold','Rate','Amount'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{visibleMappings.filter(row=>(!hideRecorded||!row.recorded||(draft.readings[row.nozzle]?.current??'')!=='')&&(!filter||`${row.machine} ${row.nozzle} ${row.fuel} ${row.tank}`.toLowerCase().includes(filter.toLowerCase()))).map(row=>{
        const entry=draft.readings[row.nozzle];const previous=entry?.previous??row.previous;const litres=entry?.current!==undefined&&entry.current!==''?Number(entry.current)-previous:null;
        return <tr key={row.nozzle}><td data-label="Machine / Nozzle"><p className="font-semibold">Machine {row.machine??'—'} · {row.nozzle}</p><p className="text-xs text-ink-500">{row.recorded?'Already recorded this shift':'Awaiting reading'}</p></td><td data-label="Fuel / Tank">{row.fuel}<br/>{row.tank}</td><td data-label="Previous">{previous.toFixed(2)}</td><td data-label="Current reading"><Input label={`${row.nozzle} current reading`} type="number" min={previous} step="0.01" value={entry?.current??''} onChange={event=>changeReading(row.nozzle,event.target.value,row.previous)}/></td><td data-label="Sold">{litres===null?'—':`${litres.toFixed(2)} L`}</td><td data-label="Rate">{row.rate===null?'Not set':`₹${row.rate.toFixed(2)}`}</td><td data-label="Amount">{litres===null||row.rate===null?'—':`₹${(litres*row.rate).toFixed(2)}`}</td></tr>;
      })}</tbody></table>{data&&!data.rows.length&&<p className="p-4 text-sm">No active nozzles in Tank Master.</p>}</div>}
      <div className="form-actions flex flex-wrap justify-between gap-4 items-center"><div><p className="font-semibold">{entries.length} readings · {totals.litres.toFixed(2)} L · ₹{totals.amount.toFixed(2)}</p>{totals.unpriced>0&&<p className="text-xs text-amber-800">{totals.unpriced} readings have no fuel rate. Their amounts are excluded from this preview.</p>}</div><div className="flex gap-2"><Button variant="secondary" disabled={mutation.isPending} onClick={()=>setDraft({requestId:'',date:'',shift:'Day',readings:{}})}>Clear batch</Button><Button type="submit" loading={mutation.isPending} disabled={!entries.length||isFetching}>Save {entries.length} Readings</Button></div></div>
    </ValidatedForm>
  </Card>;
}
