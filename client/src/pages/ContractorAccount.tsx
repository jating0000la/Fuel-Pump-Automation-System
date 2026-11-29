import { createPortal } from 'react-dom';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useContractors, useContractorLedger } from '../hooks';
import { paymentModeLabel } from '../services/labels';
import Card, { CardHeader } from '../components/ui/Card';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import Table from '../components/ui/Table';
const money=(amount:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(amount);
export default function ContractorAccount(){
  const {id=''}=useParams();const {data:master,isLoading,error}=useContractors();const {data:ledger,isLoading:ledgerLoading,error:ledgerError}=useContractorLedger(id);
  const [from,setFrom]=useState('');const [to,setTo]=useState('');
  const contractor=master?.contractors.find(row=>row.id===id);const all=ledger?.entries??[];
  const entries=all.filter(row=>(!from||row.shift_date>=from)&&(!to||row.shift_date<=to)).sort((a,b)=>a.shift_date.localeCompare(b.shift_date)||a.created_at.localeCompare(b.created_at)||a.id-b.id);
  const opening=all.filter(row=>from&&row.shift_date<from).reduce((sum,row)=>sum+(row.entry_type==='credit'?row.amount:-row.amount),0);
  const issued=entries.filter(row=>row.entry_type==='credit').reduce((sum,row)=>sum+row.amount,0);const paid=entries.filter(row=>row.entry_type==='debit').reduce((sum,row)=>sum+row.amount,0);const closing=opening+issued-paid;
  const balance=ledger?.summaries.find(row=>row.contractor_id===id)?.balance??0;
  const vehicles=master?.vehicles.filter(row=>row.contractor_id===id)??[];
  if(isLoading||ledgerLoading)return <p role="status">Loading contractor account…</p>;
  if(error||ledgerError)return <p role="alert" className="text-red-700">{((error||ledgerError) as Error).message}</p>;
  if(!contractor)return <Card><CardHeader title="Contractor not found"/><Link className="btn-secondary" to="/contractors?tab=contractors">Back to Contractors</Link></Card>;
  const statementView=(<section className="print-statement">
        <div className="mb-5"><h2 className="text-xl font-bold">Contractor Account Statement</h2><p className="font-semibold mt-2">{contractor.name} · {id}</p><p className="text-sm">{contractor.contact} · {contractor.address??''}</p><p className="text-sm mt-2">Period: {from||'Beginning'} to {to||'Latest record'}</p></div>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-y py-4 mb-4">{[['Opening balance',opening],['Credit issued',issued],['Payments received',paid],['Closing balance',closing]].map(([label,value])=><div key={label}><dt className="text-xs text-ink-500">{label}</dt><dd className="font-bold">{money(Number(value))}</dd></div>)}</dl>
        <Table history={false} data={entries} columns={[
          {key:'shift_date',header:'Date'},{key:'shift_name',header:'Shift'},{key:'vehicle_number',header:'Vehicle'},
          {key:'entry_type',header:'Transaction',render:row=>row.entry_type==='credit'?'Credit issued':'Payment received'},
          {key:'item_name',header:'Item'},{key:'discount_amount',header:'Discount',render:row=>money(Number(row.discount_amount??0))},
          {key:'issued',header:'Credit',render:row=>row.entry_type==='credit'?money(row.amount):'—'},
          {key:'paid',header:'Payment',render:row=>row.entry_type==='debit'?money(row.amount):'—'},
          {key:'payment_mode',header:'Mode',render:row=>row.payment_mode?paymentModeLabel(row.payment_mode):'—'},
          {key:'balance',header:'Balance',render:row=>money(Number(row.balance??0))},{key:'reference',header:'Reference'},
        ]}/>
      </section>);
  return <><div className="space-y-6">
    <Card><CardHeader title={`${contractor.name} · ${contractor.id}`} subtitle={`${contractor.contact}${contractor.address?` · ${contractor.address}`:''}`} action={<Link className="btn-secondary" to="/contractors?tab=contractors">All Contractors</Link>}/>
      <div className="flex flex-wrap justify-between items-end gap-4"><div><p className="text-sm text-ink-500">Outstanding balance</p><p className="text-3xl font-bold mt-1">{money(balance)}</p>{balance<0&&<p className="text-xs text-ink-500 mt-1">Advance payment available</p>}</div><div className="flex gap-2"><Link className="btn-primary" to={`/contractors?tab=entry&entry=payments&contractor=${encodeURIComponent(id)}`}>Receive Payment</Link><Link className="btn-secondary" to={`/contractors?tab=entry&entry=ledger&contractor=${encodeURIComponent(id)}`}>Issue Credit</Link></div></div>
    </Card>
    <Card><CardHeader title="Fuel Discounts"/><div className="grid grid-cols-2 sm:grid-cols-3 gap-4">{Object.entries(contractor.fuel_discounts??{}).length?Object.entries(contractor.fuel_discounts).map(([fuel,discount])=><div key={fuel}><p className="text-sm text-ink-500">{fuel}</p><p className="font-semibold">{money(Number(discount))}/L</p></div>):<p className="text-sm text-ink-500">No fuel discounts set.</p>}</div></Card>
    <Card><CardHeader title="Registered Vehicles"/><Table data={vehicles} exportName={`vehicles-${id}`} columns={[{key:'vehicle_number',header:'Vehicle'},{key:'driver_name',header:'Driver'},{key:'driver_contact',header:'Driver phone'}]}/></Card>
    <Card><CardHeader title="Account Statement" subtitle="Choose dates, then print or save the statement as PDF using your browser"/>
      <div className="no-print grid sm:grid-cols-3 gap-4 items-end"><Input label="Statement from" type="date" value={from} max={to||undefined} onChange={event=>setFrom(event.target.value)}/><Input label="Statement to" type="date" value={to} min={from||undefined} onChange={event=>setTo(event.target.value)}/><Button onClick={()=>window.print()} disabled={Boolean(from&&to&&from>to)}>Print Statement</Button></div>
      {from&&to&&from>to?<p className="text-red-700 mt-4" role="alert">From date must not be after To date.</p>:<div className="mt-6">{statementView}</div>}
    </Card>
  </div>{!(from&&to&&from>to)&&createPortal(<div className="statement-print-copy">{statementView}</div>,document.body)}</>;
}
