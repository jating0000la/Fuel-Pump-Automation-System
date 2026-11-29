import useDraftState from '../hooks/useDraftState';
import ValidatedForm from '../components/ui/ValidatedForm';
import SelectControl from '../components/ui/SelectControl';
import Correction from '../components/ui/Correction';
import { useAuth } from '../context/AuthContext';
import { useEffect, useState } from 'react';
import { useMachines, useSavePayments, useMasterFuels, useCurrentShift, useTankMaster, usePayments } from '../hooks';
import { useToast } from '../context/ToastContext';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Card, { CardHeader } from '../components/ui/Card';
import Table from '../components/ui/Table';
import Tabs from '../components/ui/Tabs';
import type { PaymentCollectorEntry, PaymentMode } from '@pump/shared';

export default function PaymentCollector() {
  const { data: machines, isLoading: machinesLoading } = useMachines();
  const saveMutation = useSavePayments();
  const { notify } = useToast();
  const [entries, setEntries] = useDraftState<PaymentCollectorEntry[]>('payments-batch', [], {label:'Pending payment batch',page:'/payments',scope:'shift'});
  const [machineId, setMachineId] = useDraftState('payment-machine', '', {label:'Collection machine',page:'/payments',scope:'shift'});
  const { data: currentShift } = useCurrentShift();
  const [rates, setRates] = useDraftState<Record<string, string>>('payment-amounts', {}, {label:'Fuel collections',page:'/payments',scope:'shift'});
  const [selectedMode, setSelectedMode] = useDraftState<PaymentMode>('payment-mode', 'cash', {label:'Collection payment mode',page:'/payments',scope:'shift'});
  const { data: fuelNames = [] } = useMasterFuels();
  const { data: tanks = [] } = useTankMaster();
  const { data: savedEntries = [] } = usePayments();
  const { user } = useAuth();
  const [salesPerson, setSalesPerson] = useDraftState('payment-person', user?.name ?? '', {label:'Collection salesperson',page:'/payments',scope:'shift'});
  const [editing, setEditing] = useState<number | null>(null);
  const FUEL_NAMES = fuelNames;
  const mappedFuels = [...new Set(tanks.filter(t => `Machine ${t.machine_no?.trim()}` === machineId).map(t => t.fuel))];

  useEffect(() => {
    if (currentShift) {
      setEntries((current) => current.map((entry) => ({
        ...entry,
        shift_date: currentShift.shiftDate,
        shift_name: currentShift.shiftName,
      })));
    }
  }, [currentShift?.shiftDate, currentShift?.shiftName]);

  function addEntry() {
    if (!machineId) {
      notify('Select a machine first', 'error');
      return;
    }
    const amount = mappedFuels.reduce((sum, fuel) => sum + (Number(rates[fuel]) || 0), 0);
    if (!salesPerson.trim() || amount <= 0 || mappedFuels.some(fuel => Number(rates[fuel] || 0) < 0)) { notify('Enter salesperson name and positive collection amounts', 'error'); return; }
    const entry: PaymentCollectorEntry = {
      machine: machineId,
      mode: selectedMode,
      shift_date: currentShift?.shiftDate ?? '',
      shift_name: currentShift?.shiftName ?? null,
      amount,
      entered_by: salesPerson.trim(),
      fuel_amounts: Object.fromEntries(mappedFuels.map(fuel => [fuel, Number(rates[fuel]) || 0])),
    };
    setEntries(editing === null ? [...entries, entry] : entries.map((row, index) => index === editing ? entry : row));
    setEditing(null);
    setRates({});
    notify('Entry added to batch', 'success');
  }

  function submit() {
    if (entries.length === 0) {
      notify('Add at least one entry first', 'error');
      return;
    }
    saveMutation.mutate(entries, {
      onSuccess: (count) => {
        notify(`${count} payment entries saved`, 'success');
        setEntries([]);
        setEditing(null);
        setRates({});
      },
      onError: (err) => notify((err as Error).message, 'error'),
    });
  }

  const machineOptions = (machines ?? []).map((m) => ({ value: m.id, label: m.name }));

  const modeLabel = (m: string): string => ({
    cash: 'Cash', upi: 'UPI', fleet_card: 'Fleet Card', bank_card: 'Bank Card',
    bank_transfer: 'Bank Transfer', others: 'Others', bank: 'Bank', cheque: 'Cheque',
  } as Record<string, string>)[m] ?? m;

  return (
    <div className="space-y-6">
      <Tabs tabs={[
        { id: 'entry', label: 'Entry' },
        { id: 'history', label: 'All Collections' },
      ]} defaultTab="entry">
        {(active) => (
          <>
            {active === 'entry' && (<>
              <Card>
                <CardHeader title="Record Machine Readings" subtitle="Enter collection amounts for fuels mapped to the selected machine" /><ValidatedForm onSubmit={addEntry} error={saveMutation.error}>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                  <div>
                    <SelectControl label="Machine" required
                      className="input"
                      value={machineId}
                      onChange={(e) => { setMachineId(e.target.value); setRates({}); }}
                      disabled={machinesLoading}
                    >
                      <option value="">Select machine...</option>
                      {machineOptions.map((m) => (
                        <option key={m.value} value={m.value}>{m.label}</option>
                      ))}
                    </SelectControl>
                  </div>
                  <div className="flex flex-col justify-end">
                    <p className="label">Current Shift</p>
                    <p className="input bg-ink-50">
                      {currentShift ? currentShift.shiftDate : 'Loading shift…'}
                    </p>
                  </div>

                </div>

                <Input label="Sales Person Name *" value={salesPerson} onChange={e => setSalesPerson(e.target.value)} />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 my-4">
                  <div>
                    <SelectControl label="Payment Mode"
                      className="input"
                      value={selectedMode}
                      onChange={(e) => setSelectedMode(e.target.value as PaymentMode)}
                    >
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="fleet_card">Fleet Card</option>
                      <option value="bank_card">Bank Card</option>
                      <option value="bank_transfer">Bank Transfer</option>
                      <option value="others">Others</option>
                    </SelectControl>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                  {FUEL_NAMES.map((fuel) => (
                    <Input
                      key={fuel}
                      className={mappedFuels.includes(fuel) ? "border-brand-500 bg-brand-50 ring-1 ring-brand-300" : "bg-ink-50"}
                      disabled={!mappedFuels.includes(fuel)}
                      min="0"
                      label={mappedFuels.includes(fuel) ? `${fuel} · Mapped` : fuel}
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={rates[fuel] ?? ''}
                      onChange={(e) => setRates({ ...rates, [fuel]: e.target.value })}
                    />
                  ))}
                </div>
                                <div className="form-actions flex justify-end">
                    <Button type="submit" className="w-full sm:w-auto">{editing === null ? "+ Add to Batch" : "Update Batch Entry"}</Button>
                  </div></ValidatedForm></Card>
              <Card>
                <CardHeader
                  title="Pending Batch"
                  subtitle={`${entries.length} entry(ies) ready to save`}
                  action={<Button disabled={!entries.length} onClick={submit} loading={saveMutation.isPending}>Save All</Button>}
                />
                <Table history={false}
                  columns={[
                    { key: 'machine', header: 'Machine', render: (r: PaymentCollectorEntry) => r.machine },
                    { key: 'entered_by', header: 'Sales Person' },
                    { key: 'fuel_amounts', header: 'Fuel Collections', render: (r: PaymentCollectorEntry) => Object.entries(r.fuel_amounts ?? {}).map(([fuel, amount]) => `${fuel}: ₹${amount.toFixed(2)}`).join(' · ') },
                      { key: 'mode', header: 'Mode', render: (r: PaymentCollectorEntry) => modeLabel(r.mode) },
                    { key: 'shift_date', header: 'Date' },
                    { key: 'amount', header: 'Amount', render: (r: PaymentCollectorEntry) => `₹${r.amount.toFixed(2)}` },
                    { key: 'actions', header: 'Actions', render: (r: PaymentCollectorEntry) => <div className="flex gap-2">
                      <Button variant="secondary" onClick={() => { setEditing(entries.indexOf(r)); setMachineId(r.machine); setSalesPerson(r.entered_by ?? ''); setSelectedMode(r.mode); setRates(Object.fromEntries(Object.entries(r.fuel_amounts ?? {}).map(([fuel, amount]) => [fuel, String(amount)]))); }}>Correct</Button>
                      <Button variant="danger" onClick={() => { setEntries(entries.filter(item => item !== r)); setEditing(null); }}>Remove</Button>
                    </div> },
                  ]}
                  data={entries}
                  emptyMessage="No entries in batch. Add readings above."
                />
              </Card>
            </>)}
            <Card><CardHeader title={active === 'history' ? 'All Collections' : 'Recent Collections'} />
              <Table columns={[
                { key: 'shift_date', header: 'Date' }, { key: 'machine', header: 'Machine' }, { key: 'entered_by', header: 'Sales Person' },
                { key: 'payment_mode', header: 'Mode' }, { key: 'amount', header: 'Amount', render: r => `₹${r.amount.toFixed(2)}` },
                { key: 'correct', header: 'Correction', render: r => <Correction path={`/payments/${r.id}`} values={{ amount: r.amount, payment_mode: r.payment_mode, entered_by: r.entered_by ?? '', fuel_amounts: r.fuel_amounts ?? {} }} fields={[
                  { key: 'entered_by', label: 'Sales Person' }, { key: 'payment_mode', label: 'Payment Mode', options: ['cash','upi','fleet_card','bank_card','bank_transfer','others'] },
                  ...Object.keys(r.fuel_amounts ?? {}).map(fuel => ({ key: `fuel:${fuel}`, label: `${fuel} Amount`, type: 'number' as const })),
                  ...(Object.keys(r.fuel_amounts ?? {}).length ? [] : [{ key: 'amount', label: 'Amount', type: 'number' as const }]),
                ]} /> },
              ]} data={active === 'history' ? savedEntries : savedEntries.slice(0, 10)} />
            </Card>
          </>
        )}
      </Tabs>
    </div>
  );
}
