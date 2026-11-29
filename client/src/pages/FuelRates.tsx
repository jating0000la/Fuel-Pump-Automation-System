import useDraftState from '../hooks/useDraftState';
import ValidatedForm from '../components/ui/ValidatedForm';
import Tabs from '../components/ui/Tabs';
import Correction from '../components/ui/Correction';
import { useFuelRates, useSaveFuelRates, useMasterFuels, useCurrentShift, useCurrentRates } from '../hooks';
import { useToast } from '../context/ToastContext';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Card, { CardHeader } from '../components/ui/Card';
import Table from '../components/ui/Table';
import type { FuelRateEntry, FuelRateRecord } from '@pump/shared';

export default function FuelRates() {
  const { data: rates, isLoading } = useFuelRates();
  const saveMutation = useSaveFuelRates();
  const { notify } = useToast();
  const [newRates, setNewRates] = useDraftState<Record<string, string>>('fuel-rates', {}, {label:'New fuel rates',page:'/fuel-rates',scope:'shift'});
  const { data: fuelNames = [] } = useMasterFuels();
  const { data: currentShift } = useCurrentShift();
  const FUEL_NAMES = fuelNames;
  const { data: currentRates = {} } = useCurrentRates();

  function save() {
    const entries: FuelRateEntry[] = FUEL_NAMES
      .filter((fuel) => newRates[fuel])
      .map((fuel) => ({
        fuelName: fuel,
        rate: parseFloat(newRates[fuel]),
        date: currentShift?.shiftDate ?? '',
      }));

    if (entries.length === 0) {
      notify('Enter at least one rate', 'error');
      return;
    }

    saveMutation.mutate(entries, {
      onSuccess: (count) => {
        notify(count ? `${count} fuel rate(s) saved` : 'Rates unchanged; previous rates continue', 'success');
        setNewRates({});
      },
      onError: (err) => notify((err as Error).message, 'error'),
    });
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">{FUEL_NAMES.map(fuel => <div className="stat-card" key={fuel}>
        <p className="text-sm text-ink-500">{fuel} · Current Rate</p><p className="text-2xl font-bold mt-2">{currentRates[fuel] ? `₹${currentRates[fuel].rate.toFixed(2)}/L` : 'Rate not set'}</p>
        <p className="text-xs text-ink-500">{currentRates[fuel]?.date ?? 'Set a rate below'}</p>
      </div>)}</div>
      <Tabs tabs={[{id:'entry',label:'Set Rates'},{id:'all',label:'All Rate History'}]} defaultTab="entry">{active => <>
      {active === 'entry' && <>
      {/* Set New Rates */}
      <Card>
        <CardHeader title="Set Fuel Rates" subtitle="Enter only changed rates. The last rate continues until changed; new rates apply from saving onward. Earlier entries keep their saved rates." /><ValidatedForm onSubmit={save} error={saveMutation.error}>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {FUEL_NAMES.map((fuel) => (
            <Input
              key={fuel}
              label={fuel}
              type="number"
              step="0.01"
              min="0.01"
              required={false}
              placeholder="₹ / litre"
              value={newRates[fuel] ?? ''}
              onChange={(e) => setNewRates({ ...newRates, [fuel]: e.target.value })}
            />
          ))}
        </div>
        <div className="form-actions mt-4 flex justify-end">
          <Button type="submit" loading={saveMutation.isPending}>Save Rates</Button>
        </div>
      </ValidatedForm></Card>

      </>}
      {/* Recent Rates Table */}
      <Card>
        <CardHeader title={active === 'all' ? 'All Rate History' : 'Recent Rate History'} subtitle="Rate changes affect new entries. Correct a saved nozzle entry separately to change its historical price." />
        <Table
          columns={[
            { key: 'fuel_name', header: 'Fuel' },
            { key: 'correct', header: 'Correction', render: (r: FuelRateRecord) => <Correction path={`/fuel-rates/${r.id}`} values={{rate:r.rate}} fields={[{key:'rate',label:'Rate (₹/L)',type:'number'}]} /> },
            { key: 'rate', header: 'Rate (₹)', render: (r: FuelRateRecord) => `₹${r.rate.toFixed(2)}` },
            { key: 'date', header: 'Effective Date' },
            { key: 'effective_at', header: 'Applies From (IST)', render: (r: FuelRateRecord) => r.effective_at ? new Date(r.effective_at).toLocaleString('en-IN', {timeZone:'Asia/Kolkata'}) : '—' },
          ]}
          data={active === 'all' ? rates ?? [] : (rates ?? []).slice(0, 10)}
          emptyMessage={isLoading ? 'Loading...' : 'No rates set yet'}
        />
      </Card>
      </>}</Tabs>
    </div>
  );
}
