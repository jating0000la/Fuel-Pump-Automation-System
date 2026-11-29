import { paymentModeLabel } from '../../services/labels';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { correctRecord } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import Button from './Button';
import Modal from './Modal';
import Input from './Input';
import SelectControl from './SelectControl';
import ValidatedForm from './ValidatedForm';
import AuditHistory from './AuditHistory';
export interface CorrectionField { key:string;label:string;type?:'number'|'text';options?:string[];required?:boolean; }
export default function Correction({path,values,fields}:{path:string;values:Record<string,unknown>;fields:CorrectionField[]}) {
  const [open,setOpen]=useState(false); const [showHistory,setShowHistory]=useState(false);
  const [draft,setDraft]=useState<Record<string,unknown>>({}); const [reason,setReason]=useState('');
  const qc=useQueryClient(); const {notify}=useToast();
  const mutation=useMutation({mutationFn:()=>{
    const body:Record<string,unknown>={...draft,reason};
    for(const prefix of ['fuel:','discount:']) {
      const key=prefix==='fuel:'?'fuel_amounts':'fuel_discounts'; const nested={...(body[key] as Record<string,number> ?? {})};
      for(const field of fields.filter(field=>field.key.startsWith(prefix))) {nested[field.key.slice(prefix.length)]=Number(body[field.key]);delete body[field.key];}
      if(fields.some(field=>field.key.startsWith(prefix))) body[key]=nested;
    }
    for (const field of fields) if (field.required === false && (body[field.key] === '' || body[field.key] == null)) delete body[field.key];
    return correctRecord(path,body);
  },onSuccess:()=>{qc.invalidateQueries();setOpen(false);notify('Correction saved with history','success');},onError:(error:Error)=>notify(error.message,'error')});
  function start() {
    setDraft({...values,...Object.fromEntries(fields.filter(field=>field.key.includes(':')).map(field=>{
      const [prefix,...name]=field.key.split(':');return[field.key,(values[prefix==='fuel'?'fuel_amounts':'fuel_discounts'] as Record<string,number> ?? {})[name.join(':')] ?? 0];
    }))});setReason('');mutation.reset();setOpen(true);
  }
  return <div className="flex flex-wrap gap-2">
    <Button variant="secondary" onClick={start}>Correct</Button><Button variant="ghost" onClick={()=>setShowHistory(true)}>History</Button>
    <Modal open={open} title="Correct Record" onClose={()=>{if(!mutation.isPending)setOpen(false);}}>
      <ValidatedForm onSubmit={()=>mutation.mutate()} error={mutation.error}>
        {fields.some(field=>field.key.startsWith('discount:')) && <p className="text-sm text-ink-600">Discount changes apply to new credit entries. Earlier issues keep their saved rate and discount.</p>}
        {path.startsWith('/fuel-rates/') && <p className="text-sm text-ink-600">Saved transactions keep their original price. To repair an earlier sale price, correct that nozzle entry separately.</p>}
        {fields.map(field=>field.options ? <SelectControl key={field.key} label={field.label} value={String(draft[field.key] ?? '')} onChange={event=>setDraft({...draft,[field.key]:event.target.value})}>{field.options.map(value=><option key={value} value={value}>{field.key.includes('mode')?paymentModeLabel(value):value}</option>)}</SelectControl>
        :<Input key={field.key} label={field.label} required={field.required ?? !['reference','description','address','driver_contact'].includes(field.key)} type={field.type ?? 'text'} step={field.type==='number'?'0.01':undefined} min={field.type==='number'?0:undefined} value={String(draft[field.key] ?? '')} onChange={event=>setDraft({...draft,[field.key]:field.type==='number'?(event.target.value===''?'':Number(event.target.value)):event.target.value})}/>)}
        <Input label="Reason for correction *" minLength={3} maxLength={500} value={reason} onChange={event=>setReason(event.target.value)} placeholder="Explain what was incorrect"/>
        <div className="form-actions flex justify-end gap-3"><Button variant="secondary" onClick={()=>setOpen(false)} disabled={mutation.isPending}>Cancel</Button><Button type="submit" loading={mutation.isPending}>Save Correction</Button></div>
      </ValidatedForm>
    </Modal>
    <Modal open={showHistory} title="Correction History" size="lg" onClose={()=>setShowHistory(false)}>{showHistory && <AuditHistory path={path}/>}</Modal>
  </div>;
}
