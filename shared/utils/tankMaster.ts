export interface TankMapping {
  tank: string;
  fuel: string;
  nozzle: string;
  machine_no: string | null;
  active?: boolean;
}

export type TankSelection = Partial<Pick<TankMapping, 'fuel' | 'tank' | 'machine_no' | 'nozzle'>>;

export function filterTankMappings<T extends TankMapping>(rows: T[], selection: TankSelection = {}): T[] {
  return rows.filter(row => row.active !== false && Object.entries(selection).every(
    ([key, value]) => !value || row[key as keyof TankSelection] === value,
  ));
}

export function tankMappingOptions(rows: TankMapping[], selection: TankSelection = {}) {
  const mapped = filterTankMappings(rows, selection);
  const values = (key: keyof TankSelection) => [...new Set(mapped.map(row => row[key]).filter(
    (value): value is string => typeof value === 'string' && Boolean(value.trim()),
  ))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return { fuels: values('fuel'), tanks: values('tank'), machines: values('machine_no'), nozzles: values('nozzle') };
}
