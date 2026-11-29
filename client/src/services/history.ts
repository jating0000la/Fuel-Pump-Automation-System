export interface HistoryOptions {
  search: string;
  from: string;
  to: string;
  dateKey?: string;
  filters: Record<string, string>;
}
export function filterHistory<T extends object>(data: T[], options: HistoryOptions): T[] {
  const query = options.search.trim().toLocaleLowerCase();
  return data.filter(item => {
    const row = item as Record<string, unknown>;
    const date = options.dateKey ? String(row[options.dateKey] ?? '').slice(0,10) : '';
    if (options.dateKey && ((options.from && date < options.from) || (options.to && date > options.to))) return false;
    if (Object.entries(options.filters).some(([key,value]) => value && String(row[key] ?? '') !== value)) return false;
    return !query || Object.values(row).some(value => (typeof value === 'object' ? JSON.stringify(value) : String(value ?? '')).toLocaleLowerCase().includes(query));
  });
}
export function csvValue(value: unknown): string {
  let text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (typeof value === 'string' && /^[=+@\t\r-]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
export function downloadCsv(filename: string, columns: string[], rows: unknown[][]): void {
  const csv = '\uFEFF' + [columns, ...rows].map(row => row.map(csvValue).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
  const anchor=document.createElement('a'); anchor.href=url; anchor.download=filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
