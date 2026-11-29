import NozzleBatch from '../components/ui/NozzleBatch';
import usePageSection from '../hooks/usePageSection';
import useDraftState from '../hooks/useDraftState';
import AuditHistory from '../components/ui/AuditHistory';
import ValidatedForm from '../components/ui/ValidatedForm';
import SelectControl from '../components/ui/SelectControl';
import Correction from '../components/ui/Correction';
import EntryForm from '../components/ui/EntryForm';
import { useEffect, useState } from 'react';
import {
  useIoclData,
  useAddFuelIn,
  useRecordNozzleReading,
  useRecordDip,
  useTankMaster,
  useCreateTankNozzle,
  useSetTankActive,
  useCurrentShift,
  useMasterFuels,
  useVoidIoclEntry,
} from '../hooks';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Button from '../components/ui/Button';
import Card, { CardHeader } from '../components/ui/Card';
import Table from '../components/ui/Table';
import Modal from '../components/ui/Modal';
import Input from '../components/ui/Input';
import Tabs from '../components/ui/Tabs';
import type {
  MasterTank,
  NozzleReading,
  DipRecord,
} from '@pump/shared';

export default function IOCL() {
  const [section,setSection]=usePageSection('overview');
  const { data, isLoading } = useIoclData();
  const { data: currentShift } = useCurrentShift();
  const { data: tankMaster } = useTankMaster(true);
  const { data: fuelNames = [] } = useMasterFuels();
  const fuelInMut = useAddFuelIn();
  const nozzleMut = useRecordNozzleReading();
  const dipMut = useRecordDip();
  const voidMut = useVoidIoclEntry();
  const tankCreateMut = useCreateTankNozzle();
  const tankActiveMut = useSetTankActive();
  const { hasRole } = useAuth();
  const { notify } = useToast();

  const canManageTanks = hasRole('admin');

  const [pendingTankStatus, setPendingTankStatus] = useState<{ tank: string; active: boolean } | null>(null);
  const [pendingVoid, setPendingVoid] = useState<{ kind: 'fuel-in' | 'nozzle' | 'dip' | 'testing'; id: number; label: string } | null>(null);

  const [voidReason,setVoidReason]=useState('');
  useEffect(()=>{setVoidReason('');},[pendingVoid?.kind,pendingVoid?.id]);
  const defaultShiftDate = currentShift?.shiftDate ?? '';
  const [fuelInForm, setFuelInForm] = useDraftState('fuel-in', { shift_date: defaultShiftDate, tank: '', fuel: '', qty: '', purpose: 'Purchase', invoice_no: '', nozzle: '' }, {label:'Fuel in',page:'/iocl?tab=fuel-in',scope:'shift'});
  const [nozzleForm, setNozzleForm] = useDraftState('nozzle-single', { shift_date: defaultShiftDate, tank: '', fuel: '', nozzle: '', current_reading: '' }, {label:'Nozzle reading',page:'/iocl?tab=nozzle',scope:'shift'});
  const [dipForm, setDipForm] = useDraftState('dip-reading', { shift_date: defaultShiftDate, tank: '', fuel: '', dip: '' }, {label:'Dip reading',page:'/iocl?tab=dip',scope:'shift'});
  const [tankForm, setTankForm] = useDraftState('tank-new', {
    tank: '', capacity: '', diameter: '', length: '', radius: '', nozzle: '', fuel: '', machine_no: '', opening_stock: '',
  }, {label:'Tank and nozzle',page:'/iocl?tab=tank-master',scope:'master'});

  const activeTanks = (tankMaster ?? []).filter(t => t.active);
  const tankOptions = Array.from(new Set(activeTanks.map((t) => t.tank))).map((tank) => ({ value: tank, label: tank }));
  const fuelOptions = fuelNames.map((f) => ({ value: f, label: f }));
  const nozzleOptions = (tank: string) =>
    activeTanks.filter((t) => t.tank === tank).map((t) => ({ value: t.nozzle, label: `${t.nozzle} · Machine ${t.machine_no ?? '—'} · ${t.fuel}` }));

  // Group tanks by tank name for overview
  const tankGroups = (tankMaster ?? []).reduce<Record<string, MasterTank[]>>((acc, t) => {
    (acc[t.tank] ??= []).push(t);
    return acc;
  }, {});
  const overviewRows = Object.entries(tankGroups).map(([tank, nozzles]) => ({
    tank,
    fuel: nozzles[0]?.fuel ?? '—',
    capacity: nozzles[0]?.capacity ?? 0,
    opening_stock: nozzles[0]?.opening_stock ?? 0,
    nozzle_count: nozzles.length,
    active: nozzles.every((n) => n.active),
  }));







  function shiftDateInput(label: string, value: string, onChange: (date: string) => void) {
    return (
      <div>
        <Input label={label} type="date" value={value || currentShift?.shiftDate || ''} onChange={(event) => onChange(event.target.value)} />
        <p className="mt-1 text-xs font-medium text-brand-700">Operational day: 6:00 AM to next day 6:00 AM (IST)</p>
      </div>
    );
  }

  function submitFuelIn() {
    if (!fuelInForm.tank || !fuelInForm.fuel || !fuelInForm.qty) {
      notify('Shift date, tank, fuel and quantity are required', 'error');
      return;
    }
    if (fuelInForm.purpose === 'Testing' && !fuelInForm.nozzle) { notify('Choose a nozzle for testing', 'error'); return; }
    fuelInMut.mutate({
      shift_date: fuelInForm.shift_date || currentShift?.shiftDate || '',
      shift_name: fuelInForm.shift_date === currentShift?.shiftDate ? currentShift.shiftName : 'Day',
      tank: fuelInForm.tank,
      fuel: fuelInForm.fuel,
      qty: parseFloat(fuelInForm.qty),
      purpose: fuelInForm.purpose || undefined,
      invoice_no: fuelInForm.invoice_no || undefined,
      nozzle: fuelInForm.nozzle || undefined,
    }, {
      onSuccess: () => { notify('Fuel-in recorded', 'success'); setFuelInForm({ shift_date: currentShift?.shiftDate ?? '', tank: '', fuel: '', qty: '', purpose: 'Purchase', invoice_no: '', nozzle: '' }); },
      onError: (err) => notify((err as Error).message, 'error'),
    });
  }

  function submitNozzle() {
    if (!nozzleForm.tank || !nozzleForm.nozzle || !nozzleForm.current_reading) {
      notify('Shift date, tank, nozzle and current reading are required', 'error');
      return;
    }
    nozzleMut.mutate({
      shift_date: nozzleForm.shift_date || currentShift?.shiftDate || '',
      shift_name: nozzleForm.shift_date === currentShift?.shiftDate ? currentShift.shiftName : 'Day',
      tank: nozzleForm.tank,
      fuel: nozzleForm.fuel,
      nozzle: nozzleForm.nozzle,
      current_reading: parseFloat(nozzleForm.current_reading),
    }, {
      onSuccess: () => { notify('Nozzle reading recorded', 'success'); setNozzleForm({ shift_date: currentShift?.shiftDate ?? '', tank: '', fuel: '', nozzle: '', current_reading: '' }); },
      onError: (err) => notify((err as Error).message, 'error'),
    });
  }

  function submitDip() {
    if (!dipForm.tank || !dipForm.fuel || !dipForm.dip) {
      notify('Shift date, tank, fuel and dip value are required', 'error');
      return;
    }
    dipMut.mutate({
      shift_date: dipForm.shift_date || currentShift?.shiftDate || '',
      shift_name: dipForm.shift_date === currentShift?.shiftDate ? currentShift.shiftName : 'Day',
      tank: dipForm.tank,
      fuel: dipForm.fuel,
      dip: parseFloat(dipForm.dip),
    }, {
      onSuccess: () => { notify('Dip recorded', 'success'); setDipForm({ shift_date: currentShift?.shiftDate ?? '', tank: '', fuel: '', dip: '' }); },
      onError: (err) => notify((err as Error).message, 'error'),
    });
  }

  function submitTankNozzle() {
    if (!tankForm.tank || !tankForm.nozzle || !tankForm.fuel) {
      notify('Tank, nozzle and fuel are required', 'error');
      return;
    }
    tankCreateMut.mutate({
      tank: tankForm.tank,
      capacity: parseFloat(tankForm.capacity) || 0,
      diameter: parseFloat(tankForm.diameter) || 0,
      length: parseFloat(tankForm.length) || 0,
      radius: parseFloat(tankForm.radius) || 0,
      nozzle: tankForm.nozzle,
      fuel: tankForm.fuel,
      machine_no: tankForm.machine_no || '',
      opening_stock: parseFloat(tankForm.opening_stock) || 0,
    }, {
      onSuccess: () => { notify('Tank/nozzle added', 'success'); setTankForm({ tank: '', capacity: '', diameter: '', length: '', radius: '', nozzle: '', fuel: '', machine_no: '', opening_stock: '' }); },
      onError: (err) => notify((err as Error).message, 'error'),
    });
  }

  function confirmTankStatus() {
    if (!pendingTankStatus) return;
    tankActiveMut.mutate(pendingTankStatus, {
      onSuccess: () => { notify(`Tank ${pendingTankStatus.active ? 'restored' : 'archived'}`, 'success'); setPendingTankStatus(null); },
      onError: (err) => notify((err as Error).message, 'error'),
    });
  }

  function confirmVoid() {
    if (!pendingVoid) return;
    voidMut.mutate({ kind: pendingVoid.kind, id: pendingVoid.id, reason:voidReason }, {
      onSuccess: () => {
        notify('Entry removed and totals recalculated', 'success');
        setPendingVoid(null);
      },
      onError: (err) => notify((err as Error).message, 'error'),
    });
  }

  const fuelMovements = [...(data?.fuelIn ?? []).map(r => ({...r, kind:'fuel-in' as const})), ...(data?.fuelTesting ?? []).map(r => ({...r,invoice_no:null,purpose:'Testing',kind:'testing' as const}))].sort((a,b) => b.timestamp.localeCompare(a.timestamp) || b.id-a.id);
  const [viewAll, setViewAll] = useState(false);
  const tabs = [
    { id: 'overview', label: 'Overview' },
    ...(canManageTanks ? [{ id: 'tank-master', label: 'Tank Master' }] : []),
    { id: 'fuel-in', label: 'Fuel-In' },
    { id: 'batch', label: 'Batch Readings' },
    { id: 'nozzle', label: 'Single Reading' },
    { id: 'dip', label: 'Dip' },
    { id: 'history', label: 'Correction History' },
  ];

  const fuelinFormView = (      <EntryForm title="Record Fuel In"  onSubmit={submitFuelIn} error={fuelInMut.error}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {shiftDateInput('Shift Date *', fuelInForm.shift_date, (shift_date) => setFuelInForm({ ...fuelInForm, shift_date }))}
          <div>
            <SelectControl label="Tank" required className="input" value={fuelInForm.tank} onChange={(e) => setFuelInForm({ ...fuelInForm, tank: e.target.value, fuel: activeTanks.find(t => t.tank === e.target.value)?.fuel ?? '', nozzle: '' })}>
              <option value="">Select tank...</option>
              {tankOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectControl>
          </div>
          <div>
            <SelectControl label="Fuel" required disabled className="input bg-brand-50" value={fuelInForm.fuel} onChange={(e) => setFuelInForm({ ...fuelInForm, fuel: e.target.value })}>
              <option value="">Select fuel...</option>
              {fuelOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectControl>
          </div>
          <Input label="Quantity (L) *" type="number" min="0.01" step="0.01" value={fuelInForm.qty} onChange={(e) => setFuelInForm({ ...fuelInForm, qty: e.target.value })} />
          <div><SelectControl label="Purpose *" required className="input" value={fuelInForm.purpose} onChange={e => setFuelInForm({...fuelInForm,purpose:e.target.value})}><option value="Purchase">Purchase</option><option value="Testing">Testing</option></SelectControl></div>
          {fuelInForm.purpose === 'Purchase' && <Input label="Invoice No." value={fuelInForm.invoice_no} onChange={(e) => setFuelInForm({ ...fuelInForm, invoice_no: e.target.value })} />}
          {fuelInForm.tank && (
            <div>
              <SelectControl label={fuelInForm.purpose === 'Testing' ? 'Nozzle *' : 'Nozzle (optional)'} required={fuelInForm.purpose === 'Testing'} className="input" value={fuelInForm.nozzle} onChange={(e) => setFuelInForm({ ...fuelInForm, nozzle: e.target.value })}>
                <option value="">—</option>
                {nozzleOptions(fuelInForm.tank).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </SelectControl>
            </div>
          )}
          <p className="text-sm text-brand-700">Machine: {activeTanks.find(t => t.nozzle === fuelInForm.nozzle)?.machine_no ?? 'Choose a nozzle'} · Fuel mapped from Tank Master</p>
          <div className="form-actions flex justify-end gap-3 pt-2 md:col-span-2">
            <Button variant="secondary" onClick={() => setFuelInForm({shift_date:currentShift?.shiftDate ?? '',tank:'',fuel:'',qty:'',purpose:'Purchase',invoice_no:'',nozzle:''})}>Reset</Button>
            <Button type="submit" loading={fuelInMut.isPending}>Record</Button>
          </div>
        </div>
      </EntryForm>);
  const nozzleFormView = (      <EntryForm title="Record Nozzle Reading"  onSubmit={submitNozzle} error={nozzleMut.error}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {shiftDateInput('Shift Date *', nozzleForm.shift_date, (shift_date) => setNozzleForm({ ...nozzleForm, shift_date }))}
          <div>
            <SelectControl label="Tank" required className="input" value={nozzleForm.tank} onChange={(e) => {
              const tankNozzles = nozzleOptions(e.target.value);
              const firstNozzle = tankNozzles[0];
              setNozzleForm({ ...nozzleForm, tank: e.target.value, nozzle: '', fuel: firstNozzle ? (tankMaster ?? []).find((t) => t.tank === e.target.value)?.fuel ?? '' : '' });
            }}>
              <option value="">Select tank...</option>
              {tankOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectControl>
          </div>
          <div>
            <SelectControl label="Nozzle" required
              className="input"
              value={nozzleForm.nozzle}
              disabled={!nozzleForm.tank}
              onChange={(e) => {
                const row = (tankMaster ?? []).find((t) => t.tank === nozzleForm.tank && t.nozzle === e.target.value);
                setNozzleForm({ ...nozzleForm, nozzle: e.target.value, fuel: row?.fuel ?? nozzleForm.fuel });
              }}
            >
              <option value="">{nozzleForm.tank ? 'Select nozzle...' : 'Select a tank first...'}</option>
              {nozzleOptions(nozzleForm.tank).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectControl>
          </div>
          <div>
            <SelectControl label="Fuel" required disabled className="input bg-brand-50" value={nozzleForm.fuel} onChange={(e) => setNozzleForm({ ...nozzleForm, fuel: e.target.value })}>
              <option value="">Select fuel...</option>
              {fuelOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectControl>
          </div>
          <Input label="Current Reading *" type="number" min="0.01" step="0.01" value={nozzleForm.current_reading} onChange={(e) => setNozzleForm({ ...nozzleForm, current_reading: e.target.value })} />
          {nozzleForm.nozzle && (() => {
            const prev = data?.nozzleReadings.find((r) => r.nozzle === nozzleForm.nozzle);
            const prevReading = prev?.current_reading;
            return prevReading !== undefined ? (
              <p className="text-sm text-ink-500">Previous reading: <span className="font-semibold">{prevReading.toFixed(2)}</span></p>
            ) : null;
          })()}
          <div className="form-actions flex justify-end gap-3 pt-2 md:col-span-2">
            <Button type="submit" loading={nozzleMut.isPending}>Record</Button>
          </div>
        </div>
      </EntryForm>);
  const dipFormView = (      <EntryForm title="Record Dip"  onSubmit={submitDip} error={dipMut.error}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {shiftDateInput('Shift Date *', dipForm.shift_date, (shift_date) => setDipForm({ ...dipForm, shift_date }))}
          <div>
            <SelectControl label="Tank" required className="input" value={dipForm.tank} onChange={(e) => {
              const row = (tankMaster ?? []).find((t) => t.tank === e.target.value);
              setDipForm({ ...dipForm, tank: e.target.value, fuel: row?.fuel ?? '' });
            }}>
              <option value="">Select tank...</option>
              {tankOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectControl>
          </div>
          <div>
            <SelectControl label="Fuel" required disabled className="input bg-brand-50" value={dipForm.fuel} onChange={(e) => setDipForm({ ...dipForm, fuel: e.target.value })}>
              <option value="">Select fuel...</option>
              {fuelOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectControl>
          </div>
          <Input label="Dip Value (mm) *" type="number" min="0.01" step="0.01" value={dipForm.dip} onChange={(e) => setDipForm({ ...dipForm, dip: e.target.value })} />
          <p className="text-xs text-ink-500">Liters will be calculated automatically based on Tank Master dimensions.</p>
          <div className="form-actions flex justify-end gap-3 pt-2 md:col-span-2">
            <Button type="submit" loading={dipMut.isPending}>Record</Button>
          </div>
        </div>
      </EntryForm>);
  const tankmasterFormView = (      <EntryForm title="Add Tank / Nozzle" size="lg" onSubmit={submitTankNozzle} error={tankCreateMut.error}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="grid grid-cols-2 gap-4 md:col-span-2">
            <Input label="Tank Name *" value={tankForm.tank} onChange={(e) => setTankForm({ ...tankForm, tank: e.target.value })} />
            <Input label="Nozzle *" value={tankForm.nozzle} onChange={(e) => setTankForm({ ...tankForm, nozzle: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-4 md:col-span-2">
            <div>
              <SelectControl label="Fuel" required className="input" value={tankForm.fuel} onChange={(e) => setTankForm({ ...tankForm, fuel: e.target.value })}>
                <option value="">Select fuel...</option>
                {fuelOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </SelectControl>
            </div>
            <Input label="Machine No." value={tankForm.machine_no} onChange={(e) => setTankForm({ ...tankForm, machine_no: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-4 md:col-span-2">
            <Input label="Capacity (L)" type="number" min="0.01" step="0.01" value={tankForm.capacity} onChange={(e) => setTankForm({ ...tankForm, capacity: e.target.value })} />
            <Input label="Opening Stock (L)" type="number" min="0.01" step="0.01" value={tankForm.opening_stock} onChange={(e) => setTankForm({ ...tankForm, opening_stock: e.target.value })} />
          </div>
          <div className="grid grid-cols-3 gap-4 md:col-span-2">
            <Input label="Diameter (cm)" type="number" min="0.01" step="0.01" value={tankForm.diameter} onChange={(e) => setTankForm({ ...tankForm, diameter: e.target.value })} />
            <Input label="Length (cm)" type="number" min="0.01" step="0.01" value={tankForm.length} onChange={(e) => setTankForm({ ...tankForm, length: e.target.value })} />
            <Input label="Radius (cm)" type="number" min="0.01" step="0.01" value={tankForm.radius} onChange={(e) => setTankForm({ ...tankForm, radius: e.target.value })} />
          </div>
          <div className="form-actions flex justify-end gap-3 pt-2 md:col-span-2">
            <Button type="submit" loading={tankCreateMut.isPending}>Add</Button>
          </div>
        </div>
      </EntryForm>);

  return (
    <div className="space-y-6">
      <Tabs activeTab={section} onTabChange={setSection} tabs={tabs} defaultTab="overview">
        {(active) => (
          <>
            {['fuel-in','nozzle','dip'].includes(active) && <div className="flex gap-3 mb-6"><Button variant={viewAll ? 'secondary' : 'primary'} onClick={() => setViewAll(false)}>Entry & Recent</Button><Button variant={viewAll ? 'primary' : 'secondary'} onClick={() => setViewAll(true)}>All Records</Button></div>}
            {active === 'batch' && <NozzleBatch/>}
            {active === 'history' && <Card><CardHeader title="Inventory Correction History"/><AuditHistory page="iocl"/></Card>}
            {active === 'overview' && (
              <Card>
                <CardHeader title="Tank Overview" subtitle="Tank summary with capacity and nozzle count" />
                <Table
                  columns={[
                    { key: 'tank', header: 'Tank' },
                    { key: 'fuel', header: 'Fuel' },
                    { key: 'capacity', header: 'Capacity (L)', render: (r: typeof overviewRows[number]) => r.capacity.toFixed(0) },
                    { key: 'opening_stock', header: 'Opening Stock (L)', render: (r: typeof overviewRows[number]) => r.opening_stock.toFixed(2) },
                    { key: 'nozzle_count', header: 'Nozzles', render: (r: typeof overviewRows[number]) => r.nozzle_count },
                    { key: 'active', header: 'Status', render: (r: typeof overviewRows[number]) => (
                      <span className={r.active ? 'badge-green' : 'badge-amber'}>{r.active ? 'Active' : 'Archived'}</span>
                    ) },
                  ]}
                  data={overviewRows}
                  emptyMessage="No tanks configured"
                />
              </Card>
            )}

            {active === 'tank-master' && canManageTanks && (<>
              {tankmasterFormView}
              <Card>
                <CardHeader
                  title="Tank & Nozzle Master"
                  subtitle="Manage all tanks, nozzles, and capacities"
                />
                <Table
                  columns={[
                    { key: 'tank', header: 'Tank' },
                    { key: 'fuel', header: 'Fuel' },
                    { key: 'nozzle', header: 'Nozzle' },
                    { key: 'machine_no', header: 'Machine', render: (r: MasterTank) => r.machine_no ?? '—' },
                    { key: 'capacity', header: 'Capacity (L)', render: (r: MasterTank) => r.capacity.toFixed(0) },
                    { key: 'opening_stock', header: 'Opening (L)', render: (r: MasterTank) => r.opening_stock.toFixed(2) },
                    { key: 'active', header: 'Status', render: (r: MasterTank) => (
                      <span className={r.active ? 'badge-green' : 'badge-amber'}>{r.active ? 'Active' : 'Archived'}</span>
                    ) },
                    { key: 'actions', header: 'Actions', render: (r: MasterTank) => (
                      <Button
                        variant={r.active ? 'danger' : 'secondary'}
                        className="text-xs px-3 py-1"
                        onClick={() => setPendingTankStatus({ tank: r.tank, active: !r.active })}
                      >
                        {r.active ? 'Archive' : 'Restore'}
                      </Button>
                    ) },
                  ]}
                  data={tankMaster ?? []}
                  emptyMessage="No tank master records"
                />
              </Card>
            </>)}

            {active === 'fuel-in' && (<>
              {!viewAll && fuelinFormView}
              <Card>
                <CardHeader
                  title={viewAll ? 'All Fuel-In & Testing' : 'Recent Fuel-In & Testing'}
                  subtitle="Purchases and fuel testing"
                />
                <Table
                  columns={[
                    { key: 'shift_date', header: 'Shift Date', render: (r: typeof fuelMovements[number]) => <span className="badge-blue font-semibold">{r.shift_date}</span> },
                    { key: 'shift_name', header: 'Shift', render: (r: typeof fuelMovements[number]) => r.shift_name ?? '—' },
                    { key: 'tank', header: 'Tank' },
                    { key: 'fuel', header: 'Fuel' },
                    { key: 'qty', header: 'Qty (L)', render: (r: typeof fuelMovements[number]) => r.qty.toFixed(2) },
                    { key: 'nozzle', header: 'Nozzle', render: (r: typeof fuelMovements[number]) => r.nozzle ?? '—' },
                    { key: 'machine', header: 'Machine', render: (r: typeof fuelMovements[number]) => tankMaster?.find(t => t.nozzle === r.nozzle)?.machine_no ?? '—' },
                    { key: 'purpose', header: 'Purpose', render: (r: typeof fuelMovements[number]) => r.purpose ?? '—' },
                    { key: 'invoice_no', header: 'Invoice', render: (r: typeof fuelMovements[number]) => r.invoice_no ?? '—' },
                    { key: 'actions', header: '', render: (r: typeof fuelMovements[number]) => (
                      <div className="flex gap-2"><Correction path={`/iocl/${r.kind}/${r.id}`} values={r.kind === 'testing' ? {qty:r.qty} : {qty:r.qty,invoice_no:r.invoice_no ?? ''}} fields={r.kind === 'testing' ? [{key:'qty',label:'Quantity (L)',type:'number'}] : [{key:'qty',label:'Quantity (L)',type:'number'},{key:'invoice_no',label:'Invoice No.'}]} /><Button variant="danger" onClick={() => setPendingVoid({kind:r.kind,id:r.id,label:`${r.tank} ${r.qty} L`})}>Remove</Button></div>
                    ) },
                  ]}
                  data={viewAll ? fuelMovements : fuelMovements.slice(0,10)}
                  emptyMessage={isLoading ? 'Loading...' : 'No fuel-in records'}
                />
              </Card>
            </>)}

            {active === 'nozzle' && (<>
              {!viewAll && nozzleFormView}
              <Card>
                <CardHeader
                  title={viewAll ? 'All Nozzle Readings' : 'Recent Nozzle Readings'}
                  subtitle="Meter readings and sale quantities"
                />
                <Table
                  columns={[
                    { key: 'shift_date', header: 'Shift Date', render: (r: NozzleReading) => <span className="badge-blue font-semibold">{r.shift_date}</span> },
                    { key: 'shift_name', header: 'Shift', render: (r: NozzleReading) => r.shift_name ?? '—' },
                    { key: 'tank', header: 'Tank' },
                    { key: 'fuel', header: 'Fuel' },
                    { key: 'nozzle', header: 'Nozzle' },
                    { key: 'previous_reading', header: 'Previous', render: (r: NozzleReading) => Number(r.previous_reading).toFixed(2) },
                    { key: 'current_reading', header: 'Current', render: (r: NozzleReading) => Number(r.current_reading).toFixed(2) },
                    { key: 'sale_qty', header: 'Sale (L)', render: (r: NozzleReading) => Number(r.sale_qty).toFixed(2) },
                    { key: 'unit_rate', header: 'Saved Rate (₹/L)', render: (r: NozzleReading) => r.unit_rate == null ? 'Not priced' : Number(r.unit_rate).toFixed(2) },
                    { key: 'amount', header: 'Amount (₹)', render: (r: NozzleReading) => r.unit_rate == null ? 'Not priced' : (Number(r.sale_qty)*Number(r.unit_rate)).toFixed(2) },
                    { key: 'actions', header: '', render: (r: NozzleReading) => (
                      <div className="flex gap-2"><Correction path={`/iocl/nozzle/${r.id}`} values={{current_reading:r.current_reading,unit_rate:r.unit_rate}} fields={[{key:'current_reading',label:'Current Reading',type:'number'},{key:'unit_rate',label:'Original Fuel Rate (₹/L)',type:'number',required:false}]} /><Button variant="danger" onClick={() => setPendingVoid({kind:'nozzle',id:r.id,label:`${r.nozzle} reading ${r.current_reading}`})}>Remove</Button></div>
                    ) },
                  ]}
                  data={viewAll ? data?.nozzleReadings ?? [] : (data?.nozzleReadings ?? []).slice(0,10)}
                  emptyMessage={isLoading ? 'Loading...' : 'No nozzle readings'}
                />
              </Card>
            </>)}

            {active === 'dip' && (<>
              {!viewAll && dipFormView}
              <Card>
                <CardHeader
                  title={viewAll ? 'All Dip Records' : 'Recent Dip Records'}
                  subtitle="Tank dip readings and calculated liters"
                />
                <Table
                  columns={[
                    { key: 'shift_date', header: 'Shift Date', render: (r: DipRecord) => <span className="badge-blue font-semibold">{r.shift_date}</span> },
                    { key: 'shift_name', header: 'Shift', render: (r: DipRecord) => r.shift_name ?? '—' },
                    { key: 'tank', header: 'Tank' },
                    { key: 'fuel', header: 'Fuel' },
                    { key: 'dip', header: 'Dip (mm)', render: (r: DipRecord) => Number(r.dip).toFixed(2) },
                    { key: 'liters', header: 'Liters', render: (r: DipRecord) => Number(r.liters).toFixed(2) },
                    { key: 'actions', header: '', render: (r: DipRecord) => (
                      <div className="flex gap-2"><Correction path={`/iocl/dip/${r.id}`} values={{dip:r.dip}} fields={[{key:'dip',label:'Dip Value (mm)',type:'number'}]} /><Button variant="danger" onClick={() => setPendingVoid({kind:'dip',id:r.id,label:`${r.tank} dip ${r.dip} mm`})}>Remove</Button></div>
                    ) },
                  ]}
                  data={viewAll ? data?.dipRecords ?? [] : (data?.dipRecords ?? []).slice(0,10)}
                  emptyMessage={isLoading ? 'Loading...' : 'No dip records'}
                />
              </Card>
            </>)}
          </>
        )}
      </Tabs>

      {/* Fuel In Modal */}


      {/* Nozzle Reading Modal */}


      {/* Dip Modal */}


      {/* Add Tank/Nozzle Modal */}


      {/* Archive/Restore Confirmation Modal */}
      <Modal open={pendingTankStatus !== null} title="Confirm" onClose={() => setPendingTankStatus(null)} size="sm">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <p className="text-sm text-ink-700">
            {pendingTankStatus?.active
              ? `Restore tank "${pendingTankStatus?.tank}"? It will be available for all operations again.`
              : `Archive tank "${pendingTankStatus?.tank}"? It will be hidden from new operations but historical data is preserved.`}
          </p>
          <div className="form-actions flex justify-end gap-3 pt-2 md:col-span-2">
            <Button variant="secondary" onClick={() => setPendingTankStatus(null)}>Cancel</Button>
            <Button variant={pendingTankStatus?.active ? 'primary' : 'danger'} onClick={confirmTankStatus} loading={tankActiveMut.isPending}>
              {pendingTankStatus?.active ? 'Restore' : 'Archive'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={pendingVoid !== null} title="Remove incorrect entry with history?" onClose={() => setPendingVoid(null)} size="sm">
        <ValidatedForm onSubmit={confirmVoid} error={voidMut.error}>
          <p className="text-sm text-ink-700">
            Remove <strong>{pendingVoid?.label}</strong>? The original entry and reason will stay in correction history. Reports and tank totals will update.
            Nozzle readings will also have downstream readings recalculated.
          </p>
          <Input label="Reason for removal *" minLength={3} maxLength={500} value={voidReason} onChange={event=>setVoidReason(event.target.value)}/><div className="form-actions flex justify-end gap-3 pt-2 md:col-span-2">
            <Button variant="secondary" onClick={() => setPendingVoid(null)}>Cancel</Button>
            <Button variant="danger" type="submit" loading={voidMut.isPending}>Remove Entry</Button>
          </div>
        </ValidatedForm>
      </Modal>
    </div>
  );
}
