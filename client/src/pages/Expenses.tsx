import useDraftState from '../hooks/useDraftState';
import ValidatedForm from '../components/ui/ValidatedForm';
import SelectControl from '../components/ui/SelectControl';
import Table from '../components/ui/Table';
import Correction from '../components/ui/Correction';
import { useSaveExpense, useCurrentShift, useExpenses } from '../hooks';
import { useToast } from '../context/ToastContext';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Card, { CardHeader } from '../components/ui/Card';
import Tabs from '../components/ui/Tabs';

const CATEGORIES = ['Fuel', 'Maintenance', 'Salary', 'Utilities', 'Rent', 'Supplies', 'Miscellaneous'];

export default function Expenses() {
  const saveMut = useSaveExpense();
  const { data: currentShift } = useCurrentShift();
  const { notify } = useToast();
  const [form, setForm] = useDraftState('expense', {
    category: 'Fuel',
    description: '',
    amount: '',
    payment_mode: 'cash',
  }, {label:'Expense entry',page:'/expenses',scope:'shift'});
  const { data: expenses = [], isLoading } = useExpenses();

  function submit() {
    if (!form.description || !form.amount) {
      notify('Description and amount are required', 'error');
      return;
    }
    const body = {
      shift_date: currentShift?.shiftDate ?? '',
      shift_name: currentShift?.shiftName ?? null,
      category: form.category,
      description: form.description,
      amount: parseFloat(form.amount),
      payment_mode: form.payment_mode,
      notes: null,
    };
    saveMut.mutate(body, {
      onSuccess: () => {
        notify('Expense saved', 'success');
        setForm({ category: 'Fuel', description: '', amount: '', payment_mode: 'cash' });
      },
      onError: (err) => notify((err as Error).message, 'error'),
    });
  }



  return (
    <div className="space-y-6">
      <Tabs tabs={[
        { id: 'new', label: 'New Expense' },
        { id: 'all', label: 'All Expenses' },
      ]} defaultTab="new">
        {(active) => (
          <>
            {active === 'new' && (
              <Card>
                <CardHeader title="Record Expense" subtitle="Add a new expense entry" /><ValidatedForm onSubmit={submit} error={saveMut.error}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <SelectControl label="Category" className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                      {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </SelectControl>
                  </div>
                  <Input label="Description *" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                  <Input label="Amount (₹) *" type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
                  <div>
                    <SelectControl label="Payment Mode" className="input" value={form.payment_mode} onChange={(e) => setForm({ ...form, payment_mode: e.target.value })}>
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="fleet_card">Fleet Card</option>
                      <option value="bank_card">Bank Card</option>
                      <option value="bank_transfer">Bank Transfer</option>
                      <option value="others">Others</option>
                    </SelectControl>
                  </div>
                  <div className="flex flex-col justify-end">
                    <p className="label">Shift Date</p>
                    <p className="input bg-ink-50">
                      {currentShift ? currentShift.shiftDate : 'Loading shift…'}
                    </p>
                  </div>
                </div>
                <div className="form-actions mt-4 flex justify-end">
                  <Button type="submit" loading={saveMut.isPending}>Save Expense</Button>
                </div>
              </ValidatedForm></Card>
            )}

            <Card><CardHeader title={active === 'all' ? 'All Expenses' : 'Recent Expenses'} />
              <Table columns={[
                { key: 'shift_date', header: 'Date' }, { key: 'category', header: 'Category' }, { key: 'description', header: 'Description' },
                { key: 'amount', header: 'Amount', render: r => `₹${r.amount.toFixed(2)}` }, { key: 'payment_mode', header: 'Mode' },
                { key: 'correct', header: 'Correction', render: r => <Correction path={`/expenses/${r.id}`} values={{ category:r.category,description:r.description,amount:r.amount,payment_mode:r.payment_mode }} fields={[
                  { key:'category',label:'Category',options:CATEGORIES },{key:'description',label:'Description'}, {key:'amount',label:'Amount',type:'number'}, {key:'payment_mode',label:'Mode',options:['cash','upi','fleet_card','bank_card','bank_transfer','others']},
                ]} /> },
              ]} data={active === 'all' ? expenses : expenses.slice(0,10)} emptyMessage={isLoading ? 'Loading…' : 'No expenses recorded'} />
            </Card>
          </>
        )}
      </Tabs>
    </div>
  );
}
