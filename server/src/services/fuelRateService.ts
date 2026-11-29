import * as fuelRateModel from '../models/fuelRateModel';
import { effectiveFuelRateDate, currentTimestamp } from '../utils/date';
import type { FuelRateEntry, FuelRatesResponse } from '@pump/shared';

export async function setFuelRates(entries: FuelRateEntry[]): Promise<number> {
  const effectiveDate = effectiveFuelRateDate();
  const fuels = await fuelRateModel.getActiveFuelNames();
  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry.fuelName)) throw new Error('Enter each fuel only once');
    seen.add(entry.fuelName);
    if (!fuels.includes(entry.fuelName)) throw new Error(`Fuel is not mapped in Tank Master: ${entry.fuelName}`);
    if (!entry.fuelName || !Number.isFinite(entry.rate) || entry.rate <= 0) {
      throw new Error(`Invalid fuel rate entry: ${JSON.stringify(entry)}`);
    }
    if (Math.abs(entry.rate * 100 - Math.round(entry.rate * 100)) > 0.00001) throw new Error('Fuel rates support two decimal places');
  }
  return fuelRateModel.insertFuelRates(effectiveDate, entries);
}

export async function getFuelRatesData(): Promise<FuelRatesResponse> {
  const [rates, fuelNames] = await Promise.all([
    fuelRateModel.getRecentRates(),
    fuelRateModel.getActiveFuelNames(),
  ]);

  // Compute current effective rates using the 6 AM IST rule
  const effectiveDate = effectiveFuelRateDate();
  const currentRates: Record<string, { rate: number; date: string }> = {};

  for (const fuelName of fuelNames) {
    const rate = await fuelRateModel.getRateForFuelOnDate(fuelName, effectiveDate);
    if (rate) {
      currentRates[fuelName] = { rate: parseFloat(String(rate.rate)), date: rate.date.slice(0, 10) };
    }
  }

  return {
    rates,
    currentRates,
    serverTime: currentTimestamp(),
  };
}

export async function getCurrentRateForFuel(fuelName: string): Promise<number | null> {
  const effectiveDate = effectiveFuelRateDate();
  const rate = await fuelRateModel.getRateForFuelOnDate(fuelName, effectiveDate);
  return rate ? parseFloat(String(rate.rate)) : null;
}
