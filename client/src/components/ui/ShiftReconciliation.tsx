import { useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentShift } from '../../hooks';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { closeReconciledShift, fetchReconciliation } from '../../services/api';
import { paymentModeLabel } from '../../services/labels';
import { downloadCsv } from '../../services/history';
import Card, { CardHeader } from './Card';
import Button from './Button';
import Input from './Input';
import SelectControl from './SelectControl';
import ValidatedForm from './ValidatedForm';
const money=(value:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(value);
export default function ShiftReconciliation() {
  const {data:current}=useCurrentShift(); const {hasRole}=useAuth(); const {notify}=useToast(); const qc=useQueryClient();
  const [params]=useSearchParams();
  const [date,setDate]=useState(params.get('date')??''); const [shift,setShift]=useState(params.get('shift')==='Day'?'Day':params.get('shift')==='Night'?'Night':''); const [opening,setOpening]=useState('0'); const [counted,setCounted]=useState(''); const [notes,setNotes]=useState('');
  useEffect(()=>{if(current){setDate(value=>value || current.shiftDate);setShift(value=>value || current.shiftName);}},[current]);
  const {data,error,isLoading,refetch}=useQuery({queryKey:['reports','reconciliation',date,shift],queryFn:()=>fetchReconciliation(date,shift),enabled:Boolean(date&&shift),refetchOnWindowFocus:false});
  useEffect(()=>{
    setOpening(String(data?.closure?.snapshot.opening_cash ?? 0));setCounted(data?.closure ? String(data.closure.counted_cash) : '');setNotes(data?.closure?.notes ?? '');
  },[date,shift,data?.closure?.closed_at]);
  const expectedCash=(data?.expectedCashWithoutFloat ?? 0)+(Number(opening)||0); const cashDifference=counted==='' ? null : Math.round((Number(counted)-expectedCash)*100)/100;
  const needsExplanation=!!data && (Math.abs(data.collectionDifference)>0.01 || (cashDifference!==null && Math.abs(cashDifference)>0.01) || data.unassignedRecords>0);
  const close=useMutation({mutationFn:()=>closeReconciledShift({date,shift,opening_cash:Number(opening),counted_cash:Number(counted),notes,fingerprint:data!.fingerprint}),onSuccess:()=>{qc.invalidateQueries({queryKey:['today-work']});qc.invalidateQueries({queryKey:['reports','reconciliation']});qc.invalidateQueries({queryKey:['correction-history']});notify('Shift review saved','success');},onError:(error:Error)=>notify(error.message,'error')});
  function exportReview() {
    if(!data)return;
    const rows:unknown[][]=[['Operational date',date],['Shift',shift],['Status',data.status],['Fuel sales',data.fuelSales],['Contractor fuel discounts',data.discounts],['Fuel issued on credit',data.fuelCredit],['Expected fuel collections',data.expectedFuelCollections],['Actual fuel collections',data.actualFuelCollections],['Collection difference',data.collectionDifference],['Product sales receipts',data.productSales],['Contractor payments received',data.contractorPayments],['Expenses',data.expenses],['Cash expenses',data.cashExpenses],['Cash issued on credit',data.cashIssued],['Opening cash',opening],['Expected cash',expectedCash],['Counted cash',counted],['Cash difference',cashDifference],['Notes',notes]];
    rows.push(...Object.entries(data.paymentsByMode).map(([mode,amount])=>[paymentModeLabel(mode),amount]));
    downloadCsv(`shift-review-${date}-${shift}.csv`,['Item','Value'],rows);
  }
  return <div className="space-y-6">
    <Card><CardHeader title="Shift Reconciliation" subtitle="Review one operational shift before closing"/>
      <div className="grid sm:grid-cols-4 gap-4 items-end"><Input label="Operational date" type="date" value={date} onChange={event=>setDate(event.target.value)}/><SelectControl label="Shift" value={shift} onChange={event=>setShift(event.target.value)}><option value="Day">Day · 6 AM–6 PM</option><option value="Night">Night · 6 PM–6 AM</option></SelectControl><Button variant="secondary" onClick={()=>refetch()} disabled={isLoading}>Refresh figures</Button><Button variant="secondary" onClick={exportReview} disabled={!data}>Export review</Button></div>
      {error && <p className="text-red-700 mt-4" role="alert">{(error as Error).message}</p>}
      {isLoading && <p role="status" className="mt-4">Loading shift figures…</p>}
    </Card>
    {data && <>
      <div className={`rounded-xl border p-4 ${data.status==='closed'?'bg-green-50 border-green-200':'bg-amber-50 border-amber-200'}`} role="status">
        <p className="font-semibold">{data.status==='closed'?'Shift reviewed and closed':data.status==='needs_review'?'Records changed after closure — review again':'Shift open for review'}</p>
        {data.closure && <p className="text-sm mt-1">Last reviewed by {data.closure.closed_by_name} · {new Date(data.closure.closed_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} · Revision {data.closure.revision}</p>}
        <p className="text-xs mt-2">Closing saves a reviewed snapshot. Later entries or corrections mark it for review again.</p>
      </div>
      {data.unpricedLiters>0 && <p role="alert" className="bg-red-50 text-red-700 rounded-lg p-4">{data.unpricedLiters.toFixed(2)} litres have no saved fuel rate. In IOCL Inventory, correct these nozzle entries with their original rate before closing.</p>}
      {data.unassignedRecords>0 && <p role="alert" className="bg-amber-50 text-amber-800 rounded-lg p-4">{data.unassignedRecords} older records have no shift label and are included in Day. Explain their treatment in the review notes.</p>}
      <Card><CardHeader title="Fuel Collections" subtitle="Meter sales less fuel discounts and fuel issued on contractor credit"/><dl className="grid sm:grid-cols-3 gap-4">
        {([['Fuel sales at saved rates',data.fuelSales],['Contractor discounts',data.discounts],['Fuel issued on credit',data.fuelCredit],['Expected fuel collections',data.expectedFuelCollections],['Recorded fuel collections',data.actualFuelCollections],['Collection difference',data.collectionDifference]] as const).map(([label,value])=><div key={label}><dt className="text-sm text-ink-500">{label}</dt><dd className={`text-xl font-semibold mt-1 ${label==='Collection difference'&&Math.abs(value)>0.01?'text-red-700':''}`}>{money(value)}</dd></div>)}
      </dl></Card>
      <Card><CardHeader title="Receipts and Expenses" subtitle="Product receipts and contractor debt payments are shown separately from machine fuel collections"/><dl className="grid sm:grid-cols-3 gap-4">
        {Object.entries(data.paymentsByMode).map(([mode,amount])=><div key={mode}><dt className="text-sm text-ink-500">{paymentModeLabel(mode)} receipts</dt><dd className="font-semibold mt-1">{money(amount)}</dd></div>)}
        <div><dt className="text-sm text-ink-500">Product receipts</dt><dd className="font-semibold">{money(data.productSales)}</dd></div><div><dt className="text-sm text-ink-500">Contractor payments</dt><dd className="font-semibold">{money(data.contractorPayments)}</dd></div><div><dt className="text-sm text-ink-500">All expenses</dt><dd className="font-semibold">{money(data.expenses)}</dd></div>
        <div><dt className="text-sm text-ink-500">Cash expenses</dt><dd className="font-semibold">{money(data.cashExpenses)}</dd></div><div><dt className="text-sm text-ink-500">Cash issued on contractor credit</dt><dd className="font-semibold">{money(data.cashIssued)}</dd></div>
      </dl></Card>
      <Card><CardHeader title="Cash Count and Closing Review" subtitle="Expected cash = opening cash + cash receipts − cash expenses − cash issued on credit"/>
        <ValidatedForm error={close.error} onSubmit={()=>close.mutate()}>
          <div className="grid sm:grid-cols-2 gap-4"><Input label="Opening cash / float (₹) *" type="number" min="0" step="0.01" value={opening} onChange={event=>setOpening(event.target.value)}/><Input label="Counted cash (₹) *" type="number" min="0" step="0.01" value={counted} onChange={event=>setCounted(event.target.value)}/></div>
          <dl className="grid grid-cols-2 gap-4 rounded-lg bg-ink-50 p-4"><div><dt className="text-sm">Expected cash</dt><dd className="text-xl font-semibold">{money(expectedCash)}</dd></div><div><dt className="text-sm">Cash difference</dt><dd className={`text-xl font-semibold ${cashDifference!==null&&Math.abs(cashDifference)>0.01?'text-red-700':''}`}>{cashDifference===null?'Enter the cash count':money(cashDifference)}</dd></div></dl>
          <Input label={needsExplanation?'Explanation for differences *':'Review notes'} required={needsExplanation} minLength={needsExplanation?3:undefined} maxLength={1000} value={notes} onChange={event=>setNotes(event.target.value)} hint={needsExplanation?'Explain the collection or cash difference before closing.':'Optional notes for this shift.'}/>
          {hasRole('manager','admin') ? <div className="form-actions flex justify-end"><Button type="submit" loading={close.isPending} disabled={data.unpricedLiters>0}>{data.closure?'Save Updated Review':'Close Reviewed Shift'}</Button></div> : <p className="text-sm text-ink-500">A manager or administrator can close this shift.</p>}
        </ValidatedForm>
      </Card>
    </>}
  </div>;
}
