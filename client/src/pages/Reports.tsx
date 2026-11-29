import usePageSection from '../hooks/usePageSection';
import ShiftReconciliation from '../components/ui/ShiftReconciliation';
import AuditHistory from '../components/ui/AuditHistory';
import { useEffect, useState } from 'react';
import { useCurrentShift, useOperationsReport } from '../hooks';
import Button from '../components/ui/Button';
import Card, { CardHeader } from '../components/ui/Card';
import Input from '../components/ui/Input';
import Table from '../components/ui/Table';
import Tabs from '../components/ui/Tabs';
import type { ContractorCreditReport, TankStockReport } from '@pump/shared';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const quantity = (value: number | null) => value === null ? '—' : value.toFixed(2);

function csvCell(value: string | number | null): string {
  const text = value === null ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export default function Reports() {
  const [section,setSection]=usePageSection('summary');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [followCurrentShiftDate, setFollowCurrentShiftDate] = useState(true);
  const { data: currentShift } = useCurrentShift();
  const { data, isLoading, isError, error } = useOperationsReport(from, to);

  useEffect(() => {
    if (currentShift && followCurrentShiftDate) {
      setFrom(currentShift.shiftDate);
      setTo(currentShift.shiftDate);
    }
  }, [currentShift?.shiftDate, followCurrentShiftDate]);

  function downloadCsv() {
    if (!data) return;
    const cp = data.collectedPayments;
    const lines = [
      ['Tank Stock', 'Tank', 'Fuel', 'Status', 'Capacity (L)', 'Opening (L)', 'Received (L)', 'Sales (L)', 'Testing (L)', 'Closing (L)', 'Dip (L)', 'Dip Date', 'Closing - Dip (L)'].map(csvCell).join(','),
      ...data.tankStocks.map((row) => [
        'Tank Stock', row.tank, row.fuel, row.active ? 'Active' : 'Archived', row.capacity, row.opening_stock, row.received, row.sales,
        row.testing, row.closing_stock, row.dip_liters, row.dip_date, row.closing_dip_gap,
      ].map(csvCell).join(',')),
      '',
      ['Sales Summary', 'Fuel Sales (L)', 'Unpriced Fuel (L)', 'Avg Fuel Rate', 'Fuel Amount', 'Product (Lube) Amount', 'Total Sales Amount'].map(csvCell).join(','),
      ['Sales Summary', data.totalSales.fuelLiters, data.totalSales.unpricedFuelLiters, data.totalSales.avgFuelRate, data.totalSales.fuelAmount, data.totalSales.productAmount, data.totalSales.totalAmount].map(csvCell).join(','),
      '',
      ['Credit Breakdown', 'Credit Fuel Amount', 'Credit Lube Amount', 'Credit Cash Issued', 'Total Credit Issued', 'Total Collected', 'Total Outstanding'].map(csvCell).join(','),
      ['Credit Breakdown', data.creditSales.creditFuelAmount, data.creditSales.creditLubeAmount, data.creditSales.creditCashIssued, data.creditSales.issued, data.creditSales.collected, data.creditSales.outstanding].map(csvCell).join(','),
      '',
      ['Contractor Credit', 'Contractor ID', 'Contractor', 'Opening Balance', 'Credit Issued', 'Payments Received', 'Closing Balance'].map(csvCell).join(','),
      ...data.creditSales.contractors.map((row) => [
        'Contractor Credit', row.contractor_id, row.contractor_name, row.opening_balance,
        row.credit_issued, row.payments_received, row.closing_balance,
      ].map(csvCell).join(',')),
      '',
      ['Collected Payments by Mode', 'Cash', 'UPI', 'Fleet Card', 'Bank Card', 'Bank Transfer', 'Others', 'Total'].map(csvCell).join(','),
      ['Collected Payments by Mode', cp.cash, cp.upi, cp.fleet_card, cp.bank_card, cp.bank_transfer, cp.others, cp.total].map(csvCell).join(','),
    ];
    const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `pump-operations-${from}-to-${to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">


      <Tabs activeTab={section} onTabChange={setSection} tabs={[
        { id: 'reconciliation', label: 'Shift Reconciliation' },
        { id: 'summary', label: 'Summary' },
        { id: 'corrections', label: 'Correction History' },
        { id: 'tank-stock', label: 'Tank Stock' },
        { id: 'credit', label: 'Credit' },
        { id: 'payments', label: 'Payments' },
      ]} defaultTab="summary">
        {(active) => (
          <>
            {active !== 'reconciliation' && active !== 'corrections' && (      <Card>
        <div className="flex flex-wrap items-end gap-4">
          <Input label="Shift Date From" type="date" value={from} onChange={(event) => { setFollowCurrentShiftDate(false); setFrom(event.target.value); }} />
          <Input label="Shift Date To" type="date" value={to} onChange={(event) => { setFollowCurrentShiftDate(false); setTo(event.target.value); }} />
          <Button variant="secondary" onClick={downloadCsv} disabled={!data}>Download CSV</Button>
        </div>
        <div className="mt-4 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Report shift-date range</p>
          <p className="mt-1 text-lg font-bold text-brand-900">
            {from || '—'}{from !== to ? ` → ${to || '—'}` : ''}
          </p>
          <p className="text-xs text-brand-800">Select calendar dates only. Each operational date includes both shifts.</p>
        </div>
        <p className="mt-3 text-xs text-ink-500">
          Dates use the 6:00 AM–6:00 AM Asia/Kolkata operational day.
          Book closing = opening + fuel received - nozzle sales - testing. Dip comparison uses the latest dip on or before the end date.
          Fuel sales amount uses the effective fuel rate for each sale date.
        </p>
        {from > to && <p className="mt-2 text-sm text-red-600">Start date must not be after end date.</p>}
        {isError && <p className="mt-2 text-sm text-red-600">{(error as Error).message}</p>}
      </Card>)}

            {active === 'reconciliation' && <ShiftReconciliation/>}
            {active === 'corrections' && <Card><CardHeader title="Correction History"/><AuditHistory/></Card>}
            {active === 'summary' && (
              <>
                {/* Summary cards */}
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <SummaryCard title="Fuel Sold" value={`${quantity(data?.totalSales.fuelLiters ?? 0)} L`} />
                  <SummaryCard title="Total Sales" value={currency.format(data?.totalSales.totalAmount ?? 0)} />
                  <SummaryCard title="Avg Fuel Rate" value={`₹${(data?.totalSales.avgFuelRate ?? 0).toFixed(2)}/L`} />
                  <SummaryCard title="Credit Issued" value={currency.format(data?.creditSales.issued ?? 0)} />
                </div>
                <Card>
                  <CardHeader title="Sales Summary" subtitle="Fuel volume/revenue, product (lube) revenue, and effective fuel rate" />
                  <dl className="space-y-3 text-sm">
                    <SummaryLine label="Fuel sold" value={`${quantity(data?.totalSales.fuelLiters ?? 0)} L`} />
                    <SummaryLine label="Fuel sales amount" value={currency.format(data?.totalSales.fuelAmount ?? 0)} />
                    <SummaryLine label="Avg fuel rate" value={`₹${(data?.totalSales.avgFuelRate ?? 0).toFixed(2)}/L`} />
                    <SummaryLine label="Fuel sold without an effective rate" value={`${quantity(data?.totalSales.unpricedFuelLiters ?? 0)} L`} />
                    <SummaryLine label="Product (lube) sales amount" value={currency.format(data?.totalSales.productAmount ?? 0)} />
                    <SummaryLine label="Total sales amount" value={currency.format(data?.totalSales.totalAmount ?? 0)} />
                  </dl>
                </Card>
              </>
            )}

            {active === 'tank-stock' && (
              <Card>
                <CardHeader title="Tank-wise Stock" subtitle={isLoading ? 'Loading report...' : `Book stock and latest dip through ${to}`} />
                <Table
                  columns={[
                    { key: 'tank', header: 'Tank' },
                    { key: 'fuel', header: 'Fuel' },
                    { key: 'active', header: 'Status', render: (row: TankStockReport) => (
                      <span className={row.active ? 'badge-green' : 'badge-amber'}>{row.active ? 'Active' : 'Archived'}</span>
                    ) },
                    { key: 'capacity', header: 'Capacity (L)', render: (row: TankStockReport) => quantity(row.capacity) },
                    { key: 'opening_stock', header: 'Opening (L)', render: (row: TankStockReport) => quantity(row.opening_stock) },
                    { key: 'received', header: 'Received (L)', render: (row: TankStockReport) => quantity(row.received) },
                    { key: 'sales', header: 'Sales (L)', render: (row: TankStockReport) => quantity(row.sales) },
                    { key: 'testing', header: 'Testing (L)', render: (row: TankStockReport) => quantity(row.testing) },
                    { key: 'closing_stock', header: 'Closing (L)', render: (row: TankStockReport) => quantity(row.closing_stock) },
                    { key: 'dip_liters', header: 'Dip (L)', render: (row: TankStockReport) => quantity(row.dip_liters) },
                    { key: 'dip_date', header: 'Dip Date', render: (row: TankStockReport) => row.dip_date ?? '—' },
                    { key: 'closing_dip_gap', header: 'Closing - Dip (L)', render: (row: TankStockReport) => (
                      <span className={row.closing_dip_gap === null ? '' : Math.abs(row.closing_dip_gap) > 0.01 ? 'badge-red' : 'badge-green'}>
                        {quantity(row.closing_dip_gap)}
                      </span>
                    ) },
                  ]}
                  data={data?.tankStocks ?? []}
                  emptyMessage={isLoading ? 'Loading...' : 'No tank stock data'}
                />
              </Card>
            )}

            {active === 'credit' && (
              <>
                <Card>
                  <CardHeader title="Contractor Credit Sales" subtitle="Credit issued, payments collected, and outstanding ledger balance" />
                  <div className="mb-4 grid grid-cols-3 gap-3 text-sm">
                    <div><p className="text-ink-500">Issued</p><p className="font-semibold">{currency.format(data?.creditSales.issued ?? 0)}</p></div>
                    <div><p className="text-ink-500">Collected</p><p className="font-semibold">{currency.format(data?.creditSales.collected ?? 0)}</p></div>
                    <div><p className="text-ink-500">Outstanding</p><p className="font-semibold">{currency.format(data?.creditSales.outstanding ?? 0)}</p></div>
                  </div>
                  <Table
                    columns={[
                      { key: 'contractor_name', header: 'Contractor' },
                      { key: 'opening_balance', header: 'Opening', render: (row: ContractorCreditReport) => currency.format(row.opening_balance) },
                      { key: 'credit_issued', header: 'Credit', render: (row: ContractorCreditReport) => currency.format(row.credit_issued) },
                      { key: 'payments_received', header: 'Collected', render: (row: ContractorCreditReport) => currency.format(row.payments_received) },
                      { key: 'closing_balance', header: 'Closing', render: (row: ContractorCreditReport) => currency.format(row.closing_balance) },
                    ]}
                    data={data?.creditSales.contractors ?? []}
                    emptyMessage="No contractor credit ledger entries"
                  />
                </Card>
                <Card>
                  <CardHeader title="Credit Breakdown" subtitle="Issued credit split by fuel, lube, and cash" />
                  <dl className="space-y-3 text-sm">
                    <SummaryLine label="Credit fuel amount" value={currency.format(data?.creditSales.creditFuelAmount ?? 0)} />
                    <SummaryLine label="Credit lube amount" value={currency.format(data?.creditSales.creditLubeAmount ?? 0)} />
                    <SummaryLine label="Credit cash issued" value={currency.format(data?.creditSales.creditCashIssued ?? 0)} />
                    <SummaryLine label="Total credit issued" value={currency.format(data?.creditSales.issued ?? 0)} />
                  </dl>
                </Card>
              </>
            )}

            {active === 'payments' && (
              <Card>
                <CardHeader title="Collected Payments by Mode" subtitle="Payment collection breakdown across all modes" />
                <dl className="space-y-3 text-sm">
                  <SummaryLine label="Cash" value={currency.format(data?.collectedPayments.cash ?? 0)} />
                  <SummaryLine label="UPI" value={currency.format(data?.collectedPayments.upi ?? 0)} />
                  <SummaryLine label="Fleet Card" value={currency.format(data?.collectedPayments.fleet_card ?? 0)} />
                  <SummaryLine label="Bank Card" value={currency.format(data?.collectedPayments.bank_card ?? 0)} />
                  <SummaryLine label="Bank Transfer" value={currency.format(data?.collectedPayments.bank_transfer ?? 0)} />
                  <SummaryLine label="Others" value={currency.format(data?.collectedPayments.others ?? 0)} />
                  <SummaryLine label="Total Collected" value={currency.format(data?.collectedPayments.total ?? 0)} />
                </dl>
              </Card>
            )}
          </>
        )}
      </Tabs>
    </div>
  );
}

function SummaryCard({ title, value }: { title: string; value: string }) {
  return <Card><p className="text-sm text-ink-500">{title}</p><p className="mt-1 text-2xl font-semibold text-ink-900">{value}</p></Card>;
}

function SummaryLine({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-4"><dt className="text-ink-500">{label}</dt><dd className="font-medium">{value}</dd></div>;
}
