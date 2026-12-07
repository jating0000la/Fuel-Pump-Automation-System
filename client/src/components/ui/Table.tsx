import { useId, useState, type ReactNode } from 'react';
import Button from './Button';
import { downloadCsv, filterHistory, historyFilterOptions, changeHistoryFilter } from '../../services/history';
import { paymentModeLabel } from '../../services/labels';

interface Column<T> { key: string; header: string; render?: (row: T) => ReactNode; exportValue?: (row: T) => unknown; }
interface TableProps<T> {
  columns: Column<T>[];
  data: T[];
  emptyMessage?: string;
  history?: boolean;
  exportName?: string;
}
const filterLabels: Record<string,string> = {fuel:'Fuel',fuel_name:'Fuel',tank:'Tank',machine:'Machine',machine_no:'Machine',nozzle:'Nozzle',contractor_name:'Contractor',category:'Category',payment_mode:'Payment mode',mode:'Payment mode',entry_type:'Entry type'};
export default function Table<T extends object>({ columns, data, emptyMessage='No data available', history=true, exportName='records' }: TableProps<T>) {
  const id=useId();
  const [search,setSearch]=useState(''); const [from,setFrom]=useState(''); const [to,setTo]=useState('');
  const [filters,setFilters]=useState<Record<string,string>>({}); const [page,setPage]=useState(1); const [pageSize,setPageSize]=useState(25);
  const rows=data as Record<string,unknown>[];
  const dateKey=['shift_date','date','created_at','timestamp'].find(key => rows.some(row => row[key]));
  const filterKeys=Object.keys(filterLabels).filter(key => rows.some(row => row[key] != null));
  const filtered=history ? filterHistory(data,{search,from,to,dateKey,filters}) : data;
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize)); const currentPage=Math.min(page,pages);
  const visible=history ? filtered.slice((currentPage-1)*pageSize,currentPage*pageSize) : filtered;
  function exportRows() {
    const included=columns.filter(column => column.header && !['actions','correct','correction'].includes(column.key));
    downloadCsv(`${exportName}.csv`,included.map(column => column.header),filtered.map(row => included.map(column => {
      if (column.exportValue) return column.exportValue(row);
      const value=(row as Record<string,unknown>)[column.key];
      if (value !== undefined) return value;
      const rendered=column.render?.(row); return typeof rendered === 'string' || typeof rendered === 'number' ? rendered : '';
    })));
  }
  return <div className="space-y-4">
    {history && <div className="history-toolbar rounded-lg bg-ink-50 p-3 space-y-3">
      <div className="flex flex-wrap gap-3 items-end">
        <div className="flex-1 min-w-[160px]"><label className="label" htmlFor={`${id}-search`}>Search records</label><input id={`${id}-search`} className="input" type="search" placeholder="Search any field…" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} /></div>
        {dateKey && <><div><label className="label" htmlFor={`${id}-from`}>From date</label><input id={`${id}-from`} className="input" type="date" value={from} max={to || undefined} onChange={e=>{setFrom(e.target.value);setPage(1);}} /></div>
        <div><label className="label" htmlFor={`${id}-to`}>To date</label><input id={`${id}-to`} className="input" type="date" value={to} min={from || undefined} onChange={e=>{setTo(e.target.value);setPage(1);}} /></div></>}
        <Button variant="secondary" onClick={exportRows} disabled={!filtered.length}>Export CSV ({filtered.length})</Button>
      </div>
      {!!filterKeys.length && <div className="flex flex-wrap gap-3">{filterKeys.map(key=><div key={key} className="min-w-[140px] flex-1"><label className="label" htmlFor={`${id}-${key}`}>{filterLabels[key]}</label><select id={`${id}-${key}`} className="input" value={filters[key] ?? ''} onChange={e=>{setFilters(changeHistoryFilter(filters,key,e.target.value));setPage(1);}}>
        <option value="">All · {filterLabels[key]}</option>{historyFilterOptions(data,key,filters).map(value=><option key={value} value={value}>{key.includes('mode') ? paymentModeLabel(value) : value}</option>)}
      </select></div>)}</div>}
      {(search || from || to || Object.values(filters).some(Boolean)) && <Button variant="ghost" onClick={()=>{setSearch('');setFrom('');setTo('');setFilters({});setPage(1);}}>Clear filters</Button>}
      {from && to && from>to && <p className="text-sm text-red-700" role="alert">From date must be before To date.</p>}
    </div>}
    {!visible.length ? <p className="py-10 text-center text-sm text-ink-500" role="status">{data.length ? 'No records match these filters.' : emptyMessage}</p> :
      <div className="overflow-x-auto"><table className="table-base responsive-table"><thead><tr>{columns.map(column=><th key={column.key} scope="col">{column.header || 'Actions'}</th>)}</tr></thead><tbody>{visible.map((row,index)=><tr key={`${String((row as Record<string,unknown>).kind ?? '')}:${String((row as Record<string,unknown>).id ?? index)}`}>{columns.map(column=><td key={column.key} data-label={column.header || 'Actions'}>{column.render ? column.render(row) : String((row as Record<string,unknown>)[column.key] ?? '—')}</td>)}</tr>)}</tbody></table></div>}
    {history && <div className="flex flex-wrap justify-between items-center gap-3 text-sm text-ink-600" aria-live="polite">
      <span>{filtered.length ? `${(currentPage-1)*pageSize+1}–${Math.min(currentPage*pageSize,filtered.length)} of ${filtered.length}` : '0 records'}</span>
      <div className="flex gap-2 items-center"><label htmlFor={`${id}-size`}>Rows</label><select id={`${id}-size`} className="input w-auto" value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPage(1);}}>{[10,25,50,100].map(size=><option key={size}>{size}</option>)}</select>
        <Button variant="secondary" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>Previous</Button><span>{currentPage} / {pages}</span><Button variant="secondary" disabled={currentPage>=pages} onClick={()=>setPage(currentPage+1)}>Next</Button>
      </div>
    </div>}
  </div>;
}
