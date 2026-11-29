import { getTankMaster } from '../models/tankMasterModel';
import * as paymentModel from '../models/paymentModel';
import type { PaymentCollectorEntry } from '@pump/shared';
import { getCurrentShiftContext } from '../utils/date';

export async function getMachines(): Promise<string[]> {
  return paymentModel.getMachines();
}

export async function savePayments(entries: PaymentCollectorEntry[]): Promise<number> {
  if (!entries.length) {
    throw new Error('No payment entries provided');
  }
  const tanks = await getTankMaster();
  for (const e of entries) {
    if (!e.machine || !['cash','upi','fleet_card','bank_card','bank_transfer','others'].includes(e.mode) || !Number.isFinite(e.amount) || e.amount <= 0) {
      throw new Error(`Invalid payment entry: ${JSON.stringify(e)}`);
    }
    const fuels = [...new Set(tanks.filter(t => `Machine ${t.machine_no?.trim()}` === e.machine).map(t => t.fuel))];
    if (!fuels.length) throw new Error('Choose an active machine from Tank Master');
    if (!e.entered_by?.trim()) throw new Error('Sales person name is required');
    if (!e.fuel_amounts || Object.keys(e.fuel_amounts).some(fuel => !fuels.includes(fuel)) || Object.values(e.fuel_amounts).some(amount => !Number.isFinite(amount) || amount < 0)) throw new Error('Enter amounts only for fuels mapped to this machine');
    e.amount = Math.round(Object.values(e.fuel_amounts).reduce((sum, amount) => sum + amount, 0) * 100) / 100;
    if (e.amount <= 0) throw new Error('Enter a positive collection amount');
  }
  const shift = getCurrentShiftContext();
  await paymentModel.insertPayments(entries.map((entry) => ({
    ...entry,
    shift_date: shift.shiftDate,
    shift_name: shift.shiftName,
  })));
  return entries.length;
}
