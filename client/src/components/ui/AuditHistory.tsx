import { useQuery } from '@tanstack/react-query';
import { fetchCorrectionHistory } from '../../services/api';
import Table from './Table';
export default function AuditHistory({path,page}:{path?:string;page?:string}) {
  const {data=[],isLoading,error}=useQuery({queryKey:['correction-history',path,page],queryFn:()=>fetchCorrectionHistory(path,page)});
  return <div className="space-y-4">
    <p className="text-sm text-ink-500">Changes are recorded with the original and corrected values, user, time, and reason. Records saved before this feature may have no correction history.</p>
    {error && <p className="text-red-700" role="alert">{(error as Error).message}</p>}
    <Table data={data} exportName="correction-history" emptyMessage={isLoading?'Loading history…':'No corrections recorded.'} columns={[
      {key:'created_at',header:'When',render:row=>new Date(row.created_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})},
      {key:'actor_name',header:'Changed by'},{key:'entity_type',header:'Record type'},{key:'entity_id',header:'Record ID'},{key:'reason',header:'Reason'},
      {key:'changes',header:'Changes',exportValue:row=>JSON.stringify({before:row.original_value,after:row.corrected_value}),render:row=>{
        const keys=[...new Set([...Object.keys(row.original_value ?? {}),...Object.keys(row.corrected_value ?? {})])].filter(key=>JSON.stringify(row.original_value?.[key])!==JSON.stringify(row.corrected_value?.[key]));
        return <dl className="space-y-2 max-w-lg">{keys.map(key=><div key={key}><dt className="font-semibold">{key.replace(/_/g,' ')}</dt><dd className="text-xs break-words">{JSON.stringify(row.original_value?.[key] ?? '—')} → {JSON.stringify(row.corrected_value?.[key] ?? 'Removed')}</dd></div>)}</dl>;
      }},
    ]}/>
  </div>;
}
