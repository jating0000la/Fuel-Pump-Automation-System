import { pool } from '../config';
import { getEntryFuelRate } from './fuelPricing';
import * as contractorModel from '../models/contractorModel';
import type { ContractorsResponse, CreditType, ContractorLedgerEntry, ContractorLedgerSummary } from '@pump/shared';
import { getCurrentShiftContext } from '../utils/date';

export async function getContractorsData(): Promise<ContractorsResponse> {
  const [contractors, vehicles, fuelNames, payments] = await Promise.all([
    contractorModel.getContractors(),
    contractorModel.getVehicles(),
    contractorModel.getActiveFuelNames(),
    contractorModel.getPayments(),
  ]);
  return { contractors, vehicles, fuelNames, payments };
}

export async function createContractor(input: {
  name: string;
  contact: string;
  email?: string;
  company?: string;
  address?: string;
  gst?: string;
  offerPerLitre?: number;
  fuelDiscounts?: Record<string, number>;
}): Promise<string> {
  if (!input.name || !input.contact) {
    throw new Error('Name and contact are required');
  }

  // Generate sequential ID: CON0001, CON0002, etc.
  const count = await contractorModel.getContractorCount();
  const id = `CON${String(count + 1).padStart(4, '0')}`;

  const allowedFuels = await contractorModel.getActiveFuelNames();
  const fuelDiscounts = Object.fromEntries(
    Object.entries(input.fuelDiscounts ?? {}).map(([fuelName, discount]) => {
      if (!allowedFuels.includes(fuelName)) throw new Error(`Unknown fuel: ${fuelName}`);
      if (!Number.isFinite(discount) || discount < 0) throw new Error(`Discount for ${fuelName} must be zero or more`);
      return [fuelName, discount];
    }),
  );
  await contractorModel.insertContractor({
    id,
    name: input.name,
    contact: input.contact,
    email: input.email ?? null,
    company: input.company ?? null,
    address: input.address ?? null,
    gst: input.gst ?? null,
    offer_per_litre: input.offerPerLitre ?? 0,
    fuel_discounts: fuelDiscounts,
  });

  return id;
}

export async function addVehicle(input: {
  contractorId: string;
  contractorName: string;
  vehicleNumber: string;
  driverName: string;
  driverContact: string;
}): Promise<void> {
  if (!input.contractorId || !input.vehicleNumber || !input.driverName) {
    throw new Error('Contractor ID, vehicle number, and driver name are required');
  }
  const contractor = await contractorModel.getContractorById(input.contractorId);
  if (!contractor) throw new Error("Contractor not found");
  const vehicle = input.vehicleNumber.replace(/[\s-]/g, "").toUpperCase();
  if (!/^(?:[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}|[0-9]{2}BH[0-9]{4}[A-Z]{1,2})$/.test(vehicle)) throw new Error("Enter a valid vehicle number, e.g. MH12AB1234");
  await contractorModel.insertVehicle({
    contractor_id: input.contractorId,
    contractor_name: contractor.name,
    vehicle_number: vehicle,
    driver_name: input.driverName,
    driver_contact: input.driverContact,
  });
}

export async function recordPayment(input: {
  contractorId: string;
  contractorName: string;
  shiftDate: string;
  amount: number;
  paymentMode: string;
  reference?: string;
  userEmail?: string;
}): Promise<void> {
  if (!input.contractorId || !Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Contractor ID and positive amount are required');
  }
  const shift = getCurrentShiftContext();
  const contractor = await contractorModel.getContractorById(input.contractorId);
  if (!contractor) throw new Error("Contractor not found");
  if (!["cash", "upi", "fleet_card", "bank_card", "bank_transfer", "others"].includes(input.paymentMode)) throw new Error("Choose a valid payment mode");
  await contractorModel.insertPayment({
    contractor_id: input.contractorId,
    contractor_name: contractor.name,
    shift_date: shift.shiftDate,
    shift_name: shift.shiftName,
    amount: input.amount,
    payment_mode: input.paymentMode,
    reference: input.reference ?? null,
    user_email: input.userEmail ?? null,
  });
}

export async function issueDriverCredit(input: {
  contractorId: string;
  contractorName: string;
  vehicleNumber: string;
  driverName: string;
  driverContact: string;
  shiftDate: string;
  creditType: CreditType;
  cashAmount?: number;
  cashRemark?: string;
  fuelName?: string;
  fuelQty?: number;
  fuelRate?: number;
  fuelAmount?: number;
  offerPerLitre?: number;
  discountAmount?: number;
  finalCreditAmount?: number;
  userEmail?: string;
}): Promise<void> {
  if (!input.contractorId || !input.vehicleNumber) {
    throw new Error('Contractor ID and vehicle number are required');
  }
  if (!['cash', 'fuel', 'both'].includes(input.creditType)) {
    throw new Error('Credit type must be cash, fuel, or both');
  }

  const shift = getCurrentShiftContext();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const contractor = await contractorModel.getContractorById(input.contractorId,client);
    if (!contractor) throw new Error("Contractor not found");
    const hasCash = input.creditType === 'cash' || input.creditType === 'both';
    const hasFuel = input.creditType === 'fuel' || input.creditType === 'both';
    if (hasCash && (!Number.isFinite(input.cashAmount) || input.cashAmount! <= 0)) throw new Error('Positive cash amount required');
    let fuelRate: number | null = null;
    let fuelAmount: number | null = null;
    let discount = 0;
    let discountAmount = 0;
    let finalFuelAmount = 0;
    if (hasFuel) {
      if (!input.fuelName || !(await contractorModel.getActiveFuelNames(client)).includes(input.fuelName) || !Number.isFinite(input.fuelQty) || input.fuelQty! <= 0) throw new Error('Mapped fuel and positive quantity required');
      fuelRate = (await getEntryFuelRate(input.fuelName,shift.shiftDate,shift.shiftName,client))?.rate ?? null;
      if (fuelRate === null) throw new Error('Set a fuel rate before issuing credit');
      discount = Math.min(fuelRate, contractor.fuel_discounts?.[input.fuelName] ?? 0);
      if (fuelRate - discount <= 0) throw new Error('Discounted fuel rate must be greater than zero');
      fuelAmount = Math.round(input.fuelQty! * fuelRate * 100) / 100;
      discountAmount = Math.round(input.fuelQty! * discount * 100) / 100;
      finalFuelAmount = Math.round(input.fuelQty! * (fuelRate-discount) * 100) / 100;
    }
    await contractorModel.insertDriverCredit({
      contractor_id: input.contractorId,
      contractor_name: contractor.name,
      vehicle_number: input.vehicleNumber,
      driver_name: input.driverName,
      driver_contact: input.driverContact,
      shift_date: shift.shiftDate,
      shift_name: shift.shiftName,
      credit_type: input.creditType,
      cash_amount: hasCash ? input.cashAmount! : null,
      cash_remark: input.cashRemark ?? null,
      fuel_name: hasFuel ? input.fuelName! : null,
      fuel_qty: hasFuel ? input.fuelQty! : null,
      fuel_rate: fuelRate,
      fuel_amount: fuelAmount,
      offer_per_litre: hasFuel ? discount : null,
      discount_amount: discountAmount,
      final_credit_amount: Math.round(((hasCash ? input.cashAmount! : 0) + finalFuelAmount) * 100) / 100,
      user_email: input.userEmail ?? null,
    },client);
    await client.query('COMMIT');
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

export async function recordLedgerEntry(input: {
  contractorId: string;
  contractorName: string;
  shiftDate: string;
  entryType: 'credit' | 'debit';
  vehicleNumber?: string;
  driverName?: string;
  driverContact?: string;
  category: 'cash' | 'fuel' | 'lube';
  fuelName?: string;
  itemName?: string;
  quantity?: number;
  rate?: number;
  amount: number;
  reference?: string;
  description?: string;
  paidAmount?: number;
  paymentMode?: string;
}): Promise<ContractorLedgerEntry> {
  if (!input.contractorId || !Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Contractor and a positive amount are required');
  }
  if (!['cash','fuel','lube'].includes(input.category)) throw new Error('Choose a valid category');
  if (!['credit', 'debit'].includes(input.entryType)) {
    throw new Error('Entry type must be credit or debit');
  }
  if (input.entryType === 'credit') {
    if (!input.vehicleNumber?.trim() || !input.driverName?.trim() || !input.driverContact?.trim()) {
      throw new Error('Vehicle number, driver name, and driver phone are required for credit entries');
    }
    if (!/^[0-9+()\-\s]{7,20}$/.test(input.driverContact.trim())) {
      throw new Error('Enter a valid driver phone number');
    }
  }

  const shift = getCurrentShiftContext();
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    let itemName = input.itemName ?? null;
    let quantity: number | null = input.quantity ?? null;
    let rate = input.rate ?? null;
    let amount = input.amount;
    let discountAmount = 0;
    let grossRate: number | null = null;
    let discountPerLitre: number | null = null;
    const contractor = await contractorModel.getContractorById(input.contractorId,client);
    if (!contractor) throw new Error("Contractor not found");
    if (input.entryType === 'credit' && input.category === 'fuel') {
      if (!input.fuelName || !Number.isFinite(input.quantity) || (input.quantity ?? 0) <= 0) {
        throw new Error('Fuel and a positive quantity are required for fuel credit');
      }
      if (!(await contractorModel.getActiveFuelNames(client)).includes(input.fuelName)) throw new Error('Choose a fuel mapped in Tank Master');
      const price = await getEntryFuelRate(input.fuelName, shift.shiftDate, shift.shiftName,client);
      const fuelRate = price?.rate ?? null;
      if (fuelRate === null) throw new Error(`No effective fuel rate found for ${input.fuelName} on ${shift.shiftDate}`);
      const discount = contractor.fuel_discounts?.[input.fuelName] ?? 0;
      rate = Math.max(0, fuelRate - discount);
      grossRate = fuelRate;
      discountPerLitre = fuelRate - rate;
      quantity = input.quantity!;
      itemName = input.fuelName;
      amount = Math.round(rate * quantity * 100) / 100;
      discountAmount = Math.round((fuelRate - rate) * quantity * 100) / 100;
      if (amount <= 0) throw new Error('Discounted fuel rate must be greater than zero');
    }
  
    const paid=input.paidAmount ?? 0;
    if(!Number.isFinite(paid) || paid<0 || (input.entryType==='credit' && paid>amount) || (input.entryType==='debit' && paid>0)) throw new Error('Paid amount must be between zero and the final amount');
    const mode=input.paymentMode ?? 'cash';
    if(!['cash','upi','fleet_card','bank_card','bank_transfer','others'].includes(mode)) throw new Error('Choose a valid payment mode');
    const entry=await contractorModel.insertLedgerEntry({
      contractor_id: input.contractorId,
      contractor_name: contractor.name,
      shift_date: shift.shiftDate,
      shift_name: shift.shiftName,
      entry_type: input.entryType,
      vehicle_number: input.entryType === 'credit' ? input.vehicleNumber!.trim().toUpperCase() : null,
      driver_name: input.entryType === 'credit' ? input.driverName!.trim() : null,
      driver_contact: input.entryType === 'credit' ? input.driverContact!.trim() : null,
      category: input.category,
      item_name: itemName,
      quantity,
      rate,
      amount,
      reference: input.reference ?? null,
      description: input.description ?? null,
      discount_amount: discountAmount,
      gross_rate: grossRate,
      discount_per_litre: discountPerLitre,
      payment_mode: input.entryType === "debit" ? mode : null,
    },client);
    if(paid>0) {
      const payment=(await client.query(`INSERT INTO contractor_payments(contractor_id,contractor_name,shift_date,shift_name,amount,payment_mode,reference)
        VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,[contractor.id,contractor.name,shift.shiftDate,shift.shiftName,paid,mode,input.reference ?? null])).rows[0];
      await client.query(`INSERT INTO contractor_ledger(contractor_id,contractor_name,shift_date,shift_name,entry_type,category,amount,payment_mode,payment_id,reference,description)
        VALUES($1,$2,$3,$4,'debit','cash',$5,$6,$7,$8,$9)`,[contractor.id,contractor.name,shift.shiftDate,shift.shiftName,paid,mode,payment.id,input.reference ?? null,`Payment against entry ${entry.id}`]);
    }
    await client.query('COMMIT');return entry;
  } catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}

export async function getContractorLedger(contractorId?: string): Promise<{
  entries: ContractorLedgerEntry[];
  summaries: ContractorLedgerSummary[];
}> {
  const [entries, summaries] = await Promise.all([
    contractorModel.getLedger(contractorId),
    contractorModel.getLedgerSummaries(),
  ]);
  return { entries, summaries };
}
