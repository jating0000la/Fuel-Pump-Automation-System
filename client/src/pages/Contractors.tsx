import { Link, useSearchParams } from 'react-router-dom';
import usePageSection from '../hooks/usePageSection';
import useDraftState from '../hooks/useDraftState';
import TransactionPreview from '../components/ui/TransactionPreview';
import SelectControl from '../components/ui/SelectControl';
import { useEffect, useState } from 'react';
import { useContractors, useCreateContractor, useAddVehicle, useRecordContractorPayment, useContractorLedger, useRecordContractorLedgerEntry, useMasterFuels, useCurrentShift, useCurrentRates } from '../hooks';
import { useToast } from '../context/ToastContext';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Card, { CardHeader } from '../components/ui/Card';
import Table from '../components/ui/Table';
import EntryForm from '../components/ui/EntryForm';
import Correction from '../components/ui/Correction';
import Tabs from '../components/ui/Tabs';
import type { Contractor, ContractorPayment } from '@pump/shared';

export default function Contractors() {
  const [section,setSection]=usePageSection('entry');
  const { data, isLoading } = useContractors();
  const createMut = useCreateContractor();
  const vehicleMut = useAddVehicle();
  const paymentMut = useRecordContractorPayment();
  const ledgerMut = useRecordContractorLedgerEntry();
  const { data: fuelNames = [] } = useMasterFuels();
  const { data: ledgerData } = useContractorLedger();
  const { data: currentShift } = useCurrentShift();
  const { data: currentRates = {} } = useCurrentRates();
  const { notify } = useToast();

  const [params,setParams]=useSearchParams();
  const entryTab=params.get('entry') || 'ledger';
  const setEntryTab=(entry:string)=>setParams(current=>{const next=new URLSearchParams(current);next.set('entry',entry);return next;},{replace:true});
  const [ledgerPaid,setLedgerPaid]=useDraftState('ledger-paid', '', {label:'Credit payment amount',page:'/contractors?tab=entry&entry=ledger',scope:'shift'});
  const [ledgerPaymentMode,setLedgerPaymentMode]=useDraftState('ledger-mode', 'cash', {label:'Credit payment mode',page:'/contractors?tab=entry&entry=ledger',scope:'shift'});
  const [ledgerFilter, setLedgerFilter] = useState('');
  const [ledgerForm, setLedgerForm] = useDraftState('ledger-entry', {
    contractor_id: '',
    entry_type: 'credit' as 'credit' | 'debit',
    vehicle_number: '',
    driver_name: '',
    driver_contact: '',
    category: 'cash' as 'cash' | 'fuel' | 'lube',
    fuel_name: '',
    item_name: '',
    quantity: '',
    rate: '',
    amount: '',
    reference: '',
    description: '',
  }, {label:'Credit entry',page:'/contractors?tab=entry&entry=ledger',scope:'shift'});

  const selectedVehicles=(data?.vehicles??[]).filter(row=>row.contractor_id===ledgerForm.contractor_id);
  const [vehicleChoice,setVehicleChoice]=useState('');
  useEffect(()=>{
    const preselected=params.get('contractor');
    if(preselected&&data?.contractors.some(row=>row.id===preselected)) {
      if(entryTab==='payments')setPaymentForm(form=>form.contractor_id===preselected?form:{...form,contractor_id:preselected});
      if(entryTab==='ledger')setLedgerForm(form=>form.contractor_id===preselected?form:{...form,contractor_id:preselected,vehicle_number:'',driver_name:'',driver_contact:''});
    }
  },[params.get('contractor'),entryTab,data?.contractors]);
  function chooseContractor(contractorId:string){setVehicleChoice('');setLedgerForm(form=>({...form,contractor_id:contractorId,vehicle_number:'',driver_name:'',driver_contact:''}));}
  function chooseVehicle(vehicleId:string){
    setVehicleChoice(vehicleId);
    const vehicle=selectedVehicles.find(row=>String(row.id)===vehicleId);
    setLedgerForm(form=>({...form,vehicle_number:vehicle?.vehicle_number??'',driver_name:vehicle?.driver_name??'',driver_contact:vehicle?.driver_contact??''}));
  }
  const selectedContractor = data?.contractors.find((contractor) => contractor.id === ledgerForm.contractor_id);
  const selectedFuelRate = currentRates[ledgerForm.fuel_name]?.rate ?? 0;
  const selectedFuelDiscount = selectedContractor?.fuel_discounts?.[ledgerForm.fuel_name] ?? 0;
  const discountedFuelRate = Math.max(0, selectedFuelRate - selectedFuelDiscount);

  const [contractorForm, setContractorForm] = useDraftState<{ name: string; contact: string; address: string; fuel_discounts: Record<string, string> }>('contractor-new', {
    name: '', contact: '', address: '', fuel_discounts: {},
  }, {label:'New contractor',page:'/contractors?tab=entry&entry=contractors',scope:'master'});
  const [vehicleForm, setVehicleForm] = useDraftState('vehicle-new', { contractor_id: '', vehicle_number: '', driver_name: '', driver_contact: '' }, {label:'New vehicle',page:'/contractors?tab=entry&entry=vehicles',scope:'master'});
  const [paymentForm, setPaymentForm] = useDraftState('contractor-payment', { contractor_id: '', amount: '', mode: 'cash', remark: '' }, {label:'Contractor payment',page:'/contractors?tab=entry&entry=payments',scope:'shift'});

  function submitContractor() {
    if (!contractorForm.name || !contractorForm.contact) {
      notify('Name and phone are required', 'error');
      return;
    }
    const fuel_discounts = Object.fromEntries(
      Object.entries(contractorForm.fuel_discounts)
        .filter(([, value]) => value !== '')
        .map(([fuelName, value]) => [fuelName, Number(value)]),
    );
    createMut.mutate({ ...contractorForm, fuel_discounts }, {
      onSuccess: (id) => {
        notify(`Contractor created: ${id}`, 'success');
        setContractorForm({ name: '', contact: '', address: '', fuel_discounts: {} });
      },
      onError: (err) => notify((err as Error).message, 'error'),
    });
  }

  function submitVehicle() {
    if (!vehicleForm.contractor_id || !vehicleForm.vehicle_number) {
      notify('Contractor and vehicle number are required', 'error');
      return;
    }
    const vehicle = vehicleForm.vehicle_number.replace(/[\s-]/g, '').toUpperCase();
    if (!/^(?:[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}|[0-9]{2}BH[0-9]{4}[A-Z]{1,2})$/.test(vehicle) || !vehicleForm.driver_name.trim()) { notify('Enter a valid vehicle number and driver name', 'error'); return; }
    vehicleMut.mutate({
      contractor_id: vehicleForm.contractor_id,
      contractor_name: contractorOptions.find((option) => option.value === vehicleForm.contractor_id)?.label ?? '',
      vehicle_number: vehicle,
      driver_name: vehicleForm.driver_name,
      driver_contact: vehicleForm.driver_contact,
    }, {
      onSuccess: () => { notify('Vehicle added', 'success'); setVehicleForm({ contractor_id: '', vehicle_number: '', driver_name: '', driver_contact: '' }); },
      onError: (err) => notify((err as Error).message, 'error'),
    });
  }

  function submitPayment() {
    if (!paymentForm.contractor_id || !paymentForm.amount) {
      notify('Contractor and amount are required', 'error');
      return;
    }
    const body = {
      contractor_id: paymentForm.contractor_id,
      contractor_name: contractorOptions.find((option) => option.value === paymentForm.contractor_id)?.label ?? '',
      shift_date: currentShift?.shiftDate ?? '',
      shift_name: currentShift?.shiftName ?? null,
      amount: parseFloat(paymentForm.amount),
      payment_mode: paymentForm.mode,
      reference: paymentForm.remark || null,
    };
    paymentMut.mutate(body, {
      onSuccess: () => { notify('Payment recorded', 'success'); setPaymentForm({ contractor_id: '', amount: '', mode: 'cash', remark: '' }); },
      onError: (err) => notify((err as Error).message, 'error'),
    });
  }

  function submitLedgerEntry() {
    if (!ledgerForm.contractor_id
      || (ledgerForm.category !== 'fuel' && !ledgerForm.amount)
      || (ledgerForm.category === 'fuel' && ledgerForm.entry_type === 'credit' && (!ledgerForm.fuel_name || !ledgerForm.quantity || discountedFuelRate <= 0))
      || (ledgerForm.entry_type === 'credit' && (!ledgerForm.vehicle_number.trim() || !ledgerForm.driver_name.trim() || !ledgerForm.driver_contact.trim()))) {
      notify(ledgerForm.entry_type === 'credit'
        ? 'Contractor, vehicle number, driver name, phone number, and amount are required'
        : 'Contractor and amount are required', 'error');
      return;
    }
    if (ledgerForm.entry_type === 'credit' && !/^[0-9+()\-\s]{7,20}$/.test(ledgerForm.driver_contact.trim())) {
      notify('Enter a valid driver phone number', 'error');
      return;
    }
    const contractor = data?.contractors.find((item) => item.id === ledgerForm.contractor_id);
    ledgerMut.mutate({
      contractorId: ledgerForm.contractor_id,
      contractorName: contractor?.name ?? '',
      shiftDate: currentShift?.shiftDate ?? '',
      entryType: ledgerForm.entry_type,
      vehicleNumber: ledgerForm.entry_type === 'credit' ? ledgerForm.vehicle_number.trim().toUpperCase() : undefined,
      driverName: ledgerForm.entry_type === 'credit' ? ledgerForm.driver_name.trim() : undefined,
      driverContact: ledgerForm.entry_type === 'credit' ? ledgerForm.driver_contact.trim() : undefined,
      category: ledgerForm.category,
      itemName: ledgerForm.category === 'fuel' ? ledgerForm.fuel_name : ledgerForm.item_name || undefined,
      quantity: ledgerForm.quantity ? parseFloat(ledgerForm.quantity) : undefined,
      rate: ledgerForm.category === 'fuel' ? discountedFuelRate : ledgerForm.rate ? parseFloat(ledgerForm.rate) : undefined,
      amount: ledgerForm.category === 'fuel' && ledgerForm.entry_type === 'credit'
        ? parseFloat(ledgerForm.quantity) * discountedFuelRate
        : parseFloat(ledgerForm.amount),
      reference: ledgerForm.reference || undefined,
      description: ledgerForm.description || undefined,
      paidAmount:ledgerForm.entry_type === 'credit' ? Number(ledgerPaid || 0) : 0,
      paymentMode:ledgerPaymentMode,
    }, {
      onSuccess: () => {
        notify('Ledger entry saved', 'success');
        setLedgerPaid('');
        setLedgerForm({
          contractor_id: '',
          entry_type: 'credit',
          vehicle_number: '',
          driver_name: '',
          driver_contact: '',
          category: 'cash',
          fuel_name: '',
          item_name: '',
          quantity: '',
          rate: '',
          amount: '',
          reference: '',
          description: '',
        });
      },
      onError: (err) => notify((err as Error).message, 'error'),
    });
  }

  function downloadLedgerCsv() {
    const entries = (ledgerData?.entries ?? []).filter((entry) =>
      !ledgerFilter || entry.contractor_id === ledgerFilter,
    );
    const header = ['Date', 'Contractor ID', 'Contractor', 'Type', 'Vehicle', 'Driver', 'Driver Phone', 'Category', 'Item', 'Quantity', 'Rate', 'Amount', 'Reference', 'Description', 'Discount Amount', 'Final Amount', 'Paid Amount', 'Payment Mode', 'Balance'];
    const escapeCsv = (value: string | number | null | undefined) =>
      `"${String(value ?? '').replace(/"/g, '""')}"`;
    const rows = entries.map((entry) => [
      entry.shift_date,
      entry.contractor_id,
      entry.contractor_name,
      entry.entry_type,
      entry.vehicle_number,
      entry.driver_name,
      entry.driver_contact,
      entry.category,
      entry.item_name,
      entry.quantity,
      entry.rate,
      entry.amount,
      entry.reference,
      entry.description,
      entry.discount_amount ?? 0,
      entry.entry_type === 'credit' ? entry.amount : 0,
      entry.entry_type === 'debit' ? entry.amount : 0,
      entry.payment_mode,
      entry.balance,
    ].map(escapeCsv).join(','));
    const csv = [header.map(escapeCsv).join(','), ...rows].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `contractor-ledger-${currentShift?.shiftDate ?? 'export'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const contractorOptions = (data?.contractors ?? []).map((c) => ({ value: c.id, label: `${c.id} — ${c.name}` }));
  const fuelOptions = fuelNames.map((f) => ({ value: f, label: f }));

  const ledgerBalance=ledgerData?.summaries.find(row=>row.contractor_id===ledgerForm.contractor_id)?.balance ?? 0;
  const paymentBalance=ledgerData?.summaries.find(row=>row.contractor_id===paymentForm.contractor_id)?.balance ?? 0;
  const gross=ledgerForm.category==='fuel' && ledgerForm.entry_type==='credit' ? (Number(ledgerForm.quantity)||0)*selectedFuelRate : Number(ledgerForm.amount)||0;
  const discount=ledgerForm.category==='fuel' && ledgerForm.entry_type==='credit' ? (Number(ledgerForm.quantity)||0)*(selectedFuelRate-discountedFuelRate) : 0;
  const finalAmount=Math.round((gross-discount)*100)/100;
  const contractorsFormView = (      <EntryForm title="New Contractor" size="lg" onSubmit={submitContractor} error={createMut.error}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input label="Name *" value={contractorForm.name} onChange={(e) => setContractorForm({ ...contractorForm, name: e.target.value })} />
          <Input label="Phone *" value={contractorForm.contact} onChange={(e) => setContractorForm({ ...contractorForm, contact: e.target.value })} />
          <Input label="Address" value={contractorForm.address} onChange={(e) => setContractorForm({ ...contractorForm, address: e.target.value })} />
          <div>
            <h4 className="text-sm font-semibold text-ink-800">Fixed Fuel Discount</h4>
            <p className="mb-3 text-xs text-ink-500">Set a discount in rupees per litre for each fuel. Leave blank for no discount.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {fuelNames.map((fuel) => (
                <Input
                  key={fuel}
                  label={`${fuel} (₹/L)`}
                  type="number"
                  min="0"
                  step="0.01"
                  value={contractorForm.fuel_discounts[fuel] ?? ''}
                  onChange={(event) => setContractorForm({
                    ...contractorForm,
                    fuel_discounts: { ...contractorForm.fuel_discounts, [fuel]: event.target.value },
                  })}
                  placeholder="0.00"
                />
              ))}
            </div>
          </div>
          <div className="form-actions flex justify-end gap-3 pt-2 md:col-span-2">
            <Button type="submit" loading={createMut.isPending}>Create</Button>
          </div>
        </div>
      </EntryForm>);
  const vehiclesFormView = (      <EntryForm title="Add Vehicle"  onSubmit={submitVehicle} error={vehicleMut.error}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <SelectControl label="Contractor" required className="input" value={vehicleForm.contractor_id} onChange={(e) => setVehicleForm({ ...vehicleForm, contractor_id: e.target.value })}>
              <option value="">Select contractor...</option>
              {contractorOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectControl>
          </div>
          <Input label="Vehicle Number *" placeholder="MH12AB1234" hint="Example: MH12AB1234 or 22BH1234AA" pattern="(?:[A-Za-z]{2}(?: |-)?[0-9]{1,2}(?: |-)?[A-Za-z]{1,3}(?: |-)?[0-9]{4}|[0-9]{2}(?: |-)?[Bb][Hh](?: |-)?[0-9]{4}(?: |-)?[A-Za-z]{1,2})" value={vehicleForm.vehicle_number} onChange={(e) => setVehicleForm({ ...vehicleForm, vehicle_number: e.target.value.toUpperCase() })} />
          <Input label="Driver Phone" value={vehicleForm.driver_contact} onChange={(e) => setVehicleForm({ ...vehicleForm, driver_contact: e.target.value })} />
          <Input label="Driver Name *" value={vehicleForm.driver_name} onChange={(e) => setVehicleForm({ ...vehicleForm, driver_name: e.target.value })} />
          <div className="form-actions flex justify-end gap-3 pt-2 md:col-span-2">
            <Button type="submit" loading={vehicleMut.isPending}>Add Vehicle</Button>
          </div>
        </div>
      </EntryForm>);
  const paymentsFormView = (      <EntryForm title="Record Payment"  onSubmit={submitPayment} error={paymentMut.error}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <SelectControl label="Contractor" required className="input" value={paymentForm.contractor_id} onChange={(e) => setPaymentForm({ ...paymentForm, contractor_id: e.target.value })}>
              <option value="">Select contractor...</option>
              {contractorOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectControl>
          </div>
          <Input label="Amount (₹) *" type="number" min="0.01" step="0.01" value={paymentForm.amount} onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })} />
          <div>
            <SelectControl label="Mode" className="input" value={paymentForm.mode} onChange={(e) => setPaymentForm({ ...paymentForm, mode: e.target.value })}>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="fleet_card">Fleet Card</option>
              <option value="bank_card">Bank Card</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="others">Others</option>
            </SelectControl>
          </div>
          <Input label="Remark" value={paymentForm.remark} onChange={(e) => setPaymentForm({ ...paymentForm, remark: e.target.value })} />
          {paymentForm.contractor_id && <TransactionPreview gross={0} discount={0} paid={Number(paymentForm.amount)||0} balance={paymentBalance} isPayment/>}
          <div className="form-actions flex justify-end gap-3 pt-2 md:col-span-2">
            <Button type="submit" loading={paymentMut.isPending}>Record</Button>
          </div>
        </div>
      </EntryForm>);
  const ledgerFormView = (      <EntryForm title="Contractor Credit / Payment Entry"  onSubmit={submitLedgerEntry} error={ledgerMut.error}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <SelectControl label="Contractor" required className="input" value={ledgerForm.contractor_id} onChange={(event) => chooseContractor(event.target.value)}>
              <option value="">Select contractor...</option>
              {contractorOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </SelectControl>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <SelectControl label="Entry Type" className="input" value={ledgerForm.entry_type} onChange={(event) => setLedgerForm({ ...ledgerForm, entry_type: event.target.value as 'credit' | 'debit' })}>
                <option value="credit">Credit issued · Fuel / Cash / Lube</option>
                <option value="debit">Payment received</option>
              </SelectControl>
            </div>
            <div>
              <SelectControl label="Category" className="input" value={ledgerForm.category} onChange={(event) => setLedgerForm({ ...ledgerForm, category: event.target.value as 'cash' | 'fuel' | 'lube' })}>
                <option value="cash">Cash</option>
                <option value="fuel">Fuel</option>
                <option value="lube">Lube Item</option>
              </SelectControl>
            </div>
          </div>
          {ledgerForm.entry_type === 'credit' && (
            <div className="md:col-span-2 space-y-4">
              <SelectControl label="Registered vehicle" value={vehicleChoice || (selectedVehicles.find(row=>row.vehicle_number===ledgerForm.vehicle_number)?.id ?? (ledgerForm.vehicle_number?'manual':''))} disabled={!ledgerForm.contractor_id} onChange={event=>chooseVehicle(event.target.value)}>
                <option value="">Choose a registered vehicle…</option>{selectedVehicles.map(vehicle=><option key={vehicle.id} value={vehicle.id}>{vehicle.vehicle_number} · {vehicle.driver_name}</option>)}<option value="manual">Enter another vehicle manually</option>
              </SelectControl>
              {!selectedVehicles.length&&ledgerForm.contractor_id&&<p className="text-xs text-ink-500">No registered vehicles yet. Enter details below or register the vehicle in the Vehicle tab.</p>}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Input
                label="Vehicle Number *" placeholder="MH12AB1234" hint="Example: MH12AB1234 or 22BH1234AA" pattern="(?:[A-Za-z]{2}(?: |-)?[0-9]{1,2}(?: |-)?[A-Za-z]{1,3}(?: |-)?[0-9]{4}|[0-9]{2}(?: |-)?[Bb][Hh](?: |-)?[0-9]{4}(?: |-)?[A-Za-z]{1,2})"
                autoComplete="off"
                value={ledgerForm.vehicle_number}
                onChange={(event) => setLedgerForm({ ...ledgerForm, vehicle_number: event.target.value })}
              />
              <Input
                label="Driver Name *"
                autoComplete="name"
                value={ledgerForm.driver_name}
                onChange={(event) => setLedgerForm({ ...ledgerForm, driver_name: event.target.value })}
              />
              <Input
                label="Driver Phone *"
                type="tel" pattern="[0-9+ ]{7,20}"
                autoComplete="tel"
                value={ledgerForm.driver_contact}
                onChange={(event) => setLedgerForm({ ...ledgerForm, driver_contact: event.target.value })}
              />
            </div>
            </div>
          )}
          {ledgerForm.category !== 'cash' && (
            <div className="grid grid-cols-3 gap-4 md:col-span-2">
              {ledgerForm.category === 'fuel' ? (
                <div>
                  <SelectControl label="Fuel *" required
                    className="input"
                    value={ledgerForm.fuel_name}
                    onChange={(event) => setLedgerForm({ ...ledgerForm, fuel_name: event.target.value })}
                  >
                    <option value="">Select fuel...</option>
                    {fuelOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </SelectControl>
                </div>
              ) : (
                <Input label="Item Name" value={ledgerForm.item_name} onChange={(event) => setLedgerForm({ ...ledgerForm, item_name: event.target.value })} />
              )}
              <Input label="Quantity *" type="number" min="0.01" step="0.01" value={ledgerForm.quantity} onChange={(event) => setLedgerForm({ ...ledgerForm, quantity: event.target.value })} />
              {ledgerForm.category === 'fuel' ? (
                <div className="rounded-lg bg-brand-50 p-3 text-sm">
                  <p className="text-ink-500">Fuel rate</p>
                  <p className="font-semibold">₹{selectedFuelRate.toFixed(2)}/L</p>
                  <p className="mt-1 text-ink-500">Contractor discount</p>
                  <p className="font-semibold text-brand-700">−₹{selectedFuelDiscount.toFixed(2)}/L</p>
                  <p className="mt-1 text-ink-500">Credit rate / amount</p>
                  <p className="font-semibold">₹{discountedFuelRate.toFixed(2)}/L · ₹{((parseFloat(ledgerForm.quantity) || 0) * discountedFuelRate).toFixed(2)}</p>
                </div>
              ) : (
                <Input label="Rate (₹)" type="number" min="0.01" step="0.01" value={ledgerForm.rate} onChange={(event) => setLedgerForm({ ...ledgerForm, rate: event.target.value })} />
              )}
            </div>
          )}
          {(ledgerForm.category !== 'fuel' || ledgerForm.entry_type === 'debit') && <Input label="Amount (₹) *" type="number" min="0.01" step="0.01" value={ledgerForm.amount} onChange={(event) => setLedgerForm({ ...ledgerForm, amount: event.target.value })} />}
          <Input label="Reference / Invoice" value={ledgerForm.reference} onChange={(event) => setLedgerForm({ ...ledgerForm, reference: event.target.value })} />
          <Input label="Description" value={ledgerForm.description} onChange={(event) => setLedgerForm({ ...ledgerForm, description: event.target.value })} />
          {ledgerForm.entry_type==='credit' && <>
            <Input label="Paid now (₹)" type="number" min="0" max={Math.max(0,finalAmount)} step="0.01" value={ledgerPaid} onChange={event=>setLedgerPaid(event.target.value)} hint="Optional payment received with this entry"/>
          </>}
            <SelectControl label="Payment mode" value={ledgerPaymentMode} onChange={event=>setLedgerPaymentMode(event.target.value)}>{['cash','upi','fleet_card','bank_card','bank_transfer','others'].map(mode=><option key={mode} value={mode}>{mode.replace(/_/g,' ')}</option>)}</SelectControl>
          {ledgerForm.contractor_id && <TransactionPreview gross={gross} discount={discount} paid={ledgerForm.entry_type==='credit' ? Number(ledgerPaid)||0 : Number(ledgerForm.amount)||0} balance={ledgerBalance} isPayment={ledgerForm.entry_type==='debit'}/>}
          <div className="form-actions flex justify-end gap-3 pt-2 md:col-span-2">
            <Button type="submit" loading={ledgerMut.isPending}>Save Entry</Button>
          </div>
        </div>
      </EntryForm>);

  return (
    <div className="space-y-6">
      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="stat-card">
          <p className="text-sm text-ink-500">Total Contractors</p>
          <p className="text-2xl font-bold text-ink-900 mt-1">{data?.contractors.length ?? 0}</p>
        </div>
        <div className="stat-card">
          <p className="text-sm text-ink-500">Registered Vehicles</p>
          <p className="text-2xl font-bold text-ink-900 mt-1">{data?.vehicles.length ?? 0}</p>
        </div>
        <div className="stat-card">
          <p className="text-sm text-ink-500">Total Payments</p>
          <p className="text-2xl font-bold text-ink-900 mt-1">{data?.payments.length ?? 0}</p>
        </div>
      </div>

      {/* Ledger Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {(ledgerData?.summaries ?? []).map((summary) => (
          <div key={summary.contractor_id} className="stat-card">
            <p className="text-sm text-ink-500">{summary.contractor_name}</p>
            <p className={`text-2xl font-bold mt-1 ${summary.balance > 0 ? 'text-accent-red' : 'text-accent-green'}`}>
              ₹{summary.balance.toFixed(2)}
            </p>
            <p className="text-xs text-ink-500 mt-1">
              Issued ₹{summary.credit.toFixed(2)} · Paid ₹{summary.debit.toFixed(2)}
            </p>
          </div>
        ))}
      </div>

      <Tabs activeTab={section} onTabChange={setSection} tabs={[
        { id: 'entry', label: 'Entry & Recent' },
        { id: 'ledger', label: 'All Ledger Entries' },
        { id: 'contractors', label: 'All Contractors' },
        { id: 'vehicles', label: 'All Vehicles' },
        { id: 'payments', label: 'All Payments' },
      ]} defaultTab="entry">
        {(active) => (
          <>
            {active === 'entry' && <div role="group" aria-label="Contractor entry type" className="flex flex-wrap gap-2">{[{id:'ledger',label:'Credit Entry'},{id:'contractors',label:'New Contractor'},{id:'vehicles',label:'Vehicle'},{id:'payments',label:'Payment'}].map(tab=><Button key={tab.id} variant={entryTab===tab.id?'primary':'secondary'} aria-pressed={entryTab===tab.id} onClick={()=>setEntryTab(tab.id)}>{tab.label}</Button>)}</div>}

            {((active === 'entry' && entryTab === 'ledger') || active === 'ledger') && (<>
              {active === 'entry' && ledgerFormView}
              <Card>
                <CardHeader
                  title="Contractor Ledger"
                  subtitle="Credit issued and payments received"
                  action={
                    <div className="flex gap-3">
                      <Button variant="secondary" onClick={downloadLedgerCsv}>Download CSV</Button>

                    </div>
                  }
                />
                <div className="mb-4 max-w-sm">
                  <select className="input" value={ledgerFilter} onChange={(event) => setLedgerFilter(event.target.value)}>
                    <option value="">All contractors</option>
                    {contractorOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </div>
                <Table
                  columns={[
                    { key: 'shift_date', header: 'Date' },
                    { key: 'shift_name', header: 'Shift' },
                    { key: 'contractor_name', header: 'Contractor' },
                    { key: 'entry_type', header: 'Type', render: (row: NonNullable<typeof ledgerData>['entries'][number]) =>
                      <span className={row.entry_type === 'credit' ? 'badge-red' : 'badge-green'}>{row.entry_type === 'credit' ? 'Credit issued' : 'Payment received'}</span>
                    },
                    { key: 'vehicle_number', header: 'Vehicle', render: (row: NonNullable<typeof ledgerData>['entries'][number]) => row.vehicle_number ?? '—' },
                    { key: 'driver_name', header: 'Driver', render: (row: NonNullable<typeof ledgerData>['entries'][number]) => row.driver_name ?? '—' },
                    { key: 'driver_contact', header: 'Driver Phone', render: (row: NonNullable<typeof ledgerData>['entries'][number]) => row.driver_contact ?? '—' },
                    { key: 'category', header: 'Category' },
                    { key: 'item_name', header: 'Item' },
                    { key: 'amount', header: 'Amount (₹)', render: (row: NonNullable<typeof ledgerData>['entries'][number]) => `₹${row.amount.toFixed(2)}` },
                    { key: 'reference', header: 'Reference' },
                    { key: 'description', header: 'Description' },
                    { key: 'discount_amount', header: 'Discount Amount', render: (row: NonNullable<typeof ledgerData>['entries'][number]) => `₹${Number(row.discount_amount ?? 0).toFixed(2)}` },
                    { key: 'final_amount', header: 'Final Amount', render: (row: NonNullable<typeof ledgerData>['entries'][number]) => row.entry_type === 'credit' ? `₹${row.amount.toFixed(2)}` : '—' },
                    { key: 'paid_amount', header: 'Paid Amount', render: (row: NonNullable<typeof ledgerData>['entries'][number]) => row.entry_type === 'debit' ? `₹${row.amount.toFixed(2)}` : '—' },
                    { key: 'payment_mode', header: 'Payment Mode' },
                    { key: 'balance', header: 'Balance', render: (row: NonNullable<typeof ledgerData>['entries'][number]) => `₹${Number(row.balance ?? 0).toFixed(2)}` },
                    { key: 'correct', header: 'Correction', render: (row: NonNullable<typeof ledgerData>['entries'][number]) => <Correction path={row.payment_id ? `/contractors/payments/${row.payment_id}` : `/contractors/ledger/${row.id}`} values={row.payment_id ? {amount:row.amount,payment_mode:row.payment_mode ?? 'cash',reference:row.reference ?? ''} : {amount:row.amount,quantity:row.quantity,reference:row.reference ?? '',description:row.description ?? ''}} fields={row.payment_id ? [{key:'amount',label:'Paid Amount',type:'number'},{key:'payment_mode',label:'Payment Mode',options:['cash','upi','fleet_card','bank_card','bank_transfer','others']},{key:'reference',label:'Reference'}] : [{key:row.category === 'fuel' && row.entry_type === 'credit' ? 'quantity' : 'amount',label:row.category === 'fuel' && row.entry_type === 'credit' ? 'Quantity' : 'Amount',type:'number'},{key:'reference',label:'Reference'},{key:'description',label:'Description'}]} /> },
                  ]}
                  data={(ledgerData?.entries ?? []).filter((entry) => !ledgerFilter || entry.contractor_id === ledgerFilter).slice(0, active === 'entry' ? 10 : undefined)}
                  emptyMessage="No ledger entries yet"
                />
              </Card>
            </>)}

            {((active === 'entry' && entryTab === 'contractors') || active === 'contractors') && (<>
              {active === 'entry' && contractorsFormView}
              <Card>
                <CardHeader
                  title="Contractors"
                  subtitle="All registered contractors"
                />
                <Table
                  columns={[
                    { key: 'id', header: 'ID' },
                    { key: 'name', header: 'Name', render:(row:Contractor)=><Link className="font-semibold text-brand-700 underline" to={`/contractors/${encodeURIComponent(row.id)}`}>{row.name}</Link> },
                    {key:'account',header:'Account',render:(row:Contractor)=><Link className="btn-secondary" to={`/contractors/${encodeURIComponent(row.id)}`}>View Account</Link>},
                    { key: 'contact', header: 'Phone' },
                    { key: 'fuel_discounts', header: 'Fuel Discounts (₹/L)', render: (r: Contractor) => Object.entries(r.fuel_discounts ?? {}).map(([fuel, discount]) => `${fuel}: ₹${Number(discount).toFixed(2)}/L`).join(' · ') || '—' },
                    { key: 'correct', header: 'Correction', render: (r: Contractor) => <Correction path={`/contractors/${r.id}`} values={{name:r.name,contact:r.contact,address:r.address ?? '',fuel_discounts:r.fuel_discounts}} fields={[{key:'name',label:'Name'},{key:'contact',label:'Phone'},{key:'address',label:'Address'},...fuelNames.map(fuel => ({key:`discount:${fuel}`,label:`${fuel} Discount (₹/L)`,type:'number' as const}))]} /> },
                    { key: 'address', header: 'Address' },
                    { key: 'created_at', header: 'Since', render: (r: Contractor) => r.created_at?.split('T')[0] ?? '—' },
                  ]}
                  data={active === 'entry' ? (data?.contractors ?? []).slice(0,10) : data?.contractors ?? []}
                  emptyMessage={isLoading ? 'Loading...' : 'No contractors yet'}
                />
              </Card>
            </>)}

            {((active === 'entry' && entryTab === 'vehicles') || active === 'vehicles') && (<>
              {active === 'entry' && vehiclesFormView}
              <Card>
                <CardHeader
                  title="Vehicles"
                />
                <Table
                  columns={[
                    { key: 'contractor_id', header: 'Contractor' },
                    { key: 'vehicle_number', header: 'Vehicle No.' },
                    { key: 'driver_contact', header: 'Driver Phone' },
                    { key: 'correct', header: 'Correction', render: (r: NonNullable<typeof data>['vehicles'][number]) => <Correction path={`/contractors/vehicles/${r.id}`} values={{vehicle_number:r.vehicle_number,driver_name:r.driver_name,driver_contact:r.driver_contact ?? ''}} fields={[{key:'vehicle_number',label:'Vehicle Number'},{key:'driver_name',label:'Driver Name'},{key:'driver_contact',label:'Driver Phone'}]} /> },
                    { key: 'driver_name', header: 'Driver' },
                  ]}
                  data={active === 'entry' ? (data?.vehicles ?? []).slice(0,10) : data?.vehicles ?? []}
                  emptyMessage="No vehicles registered"
                />
              </Card>
            </>)}

            {((active === 'entry' && entryTab === 'payments') || active === 'payments') && (<>
              {active === 'entry' && paymentsFormView}
              <Card>
                <CardHeader
                  title="Payment History"
                />
                <Table
                  columns={[
                    { key: 'contractor_id', header: 'Contractor' },
                    { key: 'amount', header: 'Amount (₹)', render: (r: ContractorPayment) => `₹${r.amount.toFixed(2)}` },
                    { key: 'payment_mode', header: 'Mode' },
                    { key: 'reference', header: 'Reference' },
                    { key: 'correct', header: 'Correction', render: (r: ContractorPayment) => <Correction path={`/contractors/payments/${r.id}`} values={{amount:r.amount,payment_mode:r.payment_mode,reference:r.reference ?? ''}} fields={[{key:'amount',label:'Paid Amount',type:'number'},{key:'payment_mode',label:'Payment Mode',options:['cash','upi','fleet_card','bank_card','bank_transfer','others']},{key:'reference',label:'Reference'}]} /> },
                    { key: 'created_at', header: 'Date', render: (r: ContractorPayment) => r.created_at?.split('T')[0] ?? '—' },
                  ]}
                  data={active === 'entry' ? (data?.payments ?? []).slice(0,10) : data?.payments ?? []}
                  emptyMessage="No payments recorded"
                />
              </Card>
            </>)}
          </>
        )}
      </Tabs>

      {/* Modals */}







    </div>
  );
}
