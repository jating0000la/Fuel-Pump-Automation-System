import type { ContractorCreditReport, OperationsReport, TankStockReport } from '@pump/shared';
import * as reportModel from '../models/reportModel';

function toNumber(value: string | number | boolean | null): number {
  return value === null ? 0 : Number(value);
}

function nullableNumber(value: string | number | boolean | null): number | null {
  return value === null ? null : Number(value);
}

function nullableDate(value: string | number | boolean | null): string | null {
  if (value === null) return null;
  return String(value).slice(0, 10);
}

export async function getOperationsReport(from: string, to: string): Promise<OperationsReport> {
  const [stockRows, sales, creditRows, creditBreakdown, paymentsByMode] = await Promise.all([
    reportModel.getTankStocks(from, to),
    reportModel.getSalesTotals(from, to),
    reportModel.getContractorCreditTotals(from, to),
    reportModel.getContractorCreditBreakdown(from, to),
    reportModel.getPaymentsByMode(from, to),
  ]);
  const tankStocks: TankStockReport[] = stockRows.map((row) => ({
    tank: String(row.tank),
    fuel: String(row.fuel),
    active: Boolean(row.active),
    capacity: toNumber(row.capacity),
    opening_stock: toNumber(row.opening_stock),
    received: toNumber(row.received),
    sales: toNumber(row.sales),
    testing: toNumber(row.testing),
    closing_stock: toNumber(row.closing_stock),
    dip_liters: nullableNumber(row.dip_liters),
    dip_date: nullableDate(row.dip_date),
    closing_dip_gap: nullableNumber(row.closing_dip_gap),
  }));
  const contractors: ContractorCreditReport[] = creditRows.map((row) => ({
    contractor_id: String(row.contractor_id),
    contractor_name: String(row.contractor_name),
    opening_balance: toNumber(row.opening_balance),
    credit_issued: toNumber(row.credit_issued),
    payments_received: toNumber(row.payments_received),
    closing_balance: toNumber(row.closing_balance),
  }));
  const fuelAmount = toNumber(sales.fuel_amount);
  const productAmount = toNumber(sales.product_amount);
  const fuelLiters = toNumber(sales.fuel_liters);
  const creditIssued = contractors.reduce((sum, contractor) => sum + contractor.credit_issued, 0);
  const paymentsReceived = contractors.reduce((sum, contractor) => sum + contractor.payments_received, 0);

  return {
    from,
    to,
    tankStocks,
    totalSales: {
      fuelLiters,
      fuelAmount,
      unpricedFuelLiters: toNumber(sales.unpriced_fuel_liters),
      productAmount,
      totalAmount: fuelAmount + productAmount,
      avgFuelRate: fuelLiters > 0 ? fuelAmount / fuelLiters : 0,
    },
    totalTestingLiters: tankStocks.reduce((sum, tank) => sum + tank.testing, 0),
    creditSales: {
      issued: creditIssued,
      collected: paymentsReceived,
      outstanding: contractors.reduce((sum, contractor) => sum + contractor.closing_balance, 0),
      contractors,
      creditFuelAmount: creditBreakdown.fuel,
      creditLubeAmount: creditBreakdown.lube,
      creditCashIssued: creditBreakdown.cash,
    },
    collectedPayments: {
      cash: paymentsByMode.cash,
      upi: paymentsByMode.upi,
      fleet_card: paymentsByMode.fleet_card,
      bank_card: paymentsByMode.bank_card,
      bank_transfer: paymentsByMode.bank_transfer,
      others: paymentsByMode.others,
      total: Object.values(paymentsByMode).reduce((sum, v) => sum + v, 0),
    },
  };
}
