import type { MasterTank, TankNozzleInput } from '@pump/shared';
import * as tankMasterModel from '../models/tankMasterModel';

export async function getTankMaster(includeInactive = false): Promise<MasterTank[]> {
  return tankMasterModel.getTankMaster(includeInactive);
}

export async function addTankNozzle(input: TankNozzleInput): Promise<MasterTank[]> {
  if (!input || typeof input !== 'object') throw new Error('Tank details are required.');
  const tank = typeof input.tank === 'string' ? input.tank.trim() : '';
  const fuel = typeof input.fuel === 'string' ? input.fuel.trim() : '';
  const nozzles = Array.isArray(input?.nozzles)
    ? input.nozzles.map((row) => ({
      nozzle: typeof row?.nozzle === 'string' ? row.nozzle.trim() : '',
      machine_no: typeof row?.machine_no === 'string' ? row.machine_no.trim() : '',
    }))
    : [];
  const values = [input.capacity, input.diameter, input.length, input.radius, input.opening_stock];
  if (!tank || !fuel || !nozzles.length || nozzles.some((row) => !row.nozzle || !row.machine_no)
    || values.some((value) => !Number.isFinite(value)) || nozzles.length > 500) {
    throw new Error('Tank, fuel, at least one nozzle and machine number, and valid numeric details are required.');
  }
  if (new Set(nozzles.map((row) => row.nozzle)).size !== nozzles.length) {
    throw new Error('Each nozzle number must be unique.');
  }
  if (input.capacity <= 0 || !Number.isInteger(input.capacity)) {
    throw new Error('Tank capacity must be a positive whole number of liters.');
  }
  if (input.opening_stock < 0 || input.opening_stock > input.capacity || !Number.isInteger(input.opening_stock)) {
    throw new Error('Opening stock must be a whole number between zero and tank capacity.');
  }
  if (input.diameter < 0 || input.length < 0 || input.radius < 0) {
    throw new Error('Tank dimensions cannot be negative.');
  }
  const dimensionsEntered = input.diameter > 0 || input.length > 0 || input.radius > 0;
  if (dimensionsEntered && (input.diameter <= 0 || input.length <= 0)) {
    throw new Error('Enter a positive diameter and length, or leave all dimensions at zero.');
  }
  if (tank.length > 100 || fuel.length > 50
    || nozzles.some((row) => row.nozzle.length > 50 || row.machine_no.length > 50)) {
    throw new Error('One or more tank master values exceed the supported length.');
  }
  const radius = dimensionsEntered && input.radius === 0 ? input.diameter / 2 : input.radius;
  if (dimensionsEntered && radius <= 0) throw new Error('Tank radius must be positive.');
  if (dimensionsEntered && Math.abs(radius * 2 - input.diameter) > 0.000001) {
    throw new Error('Tank radius must be half the diameter.');
  }
  if ([input.diameter, input.length, radius].some(value => value >= 100000000
    || Math.abs(value * 100 - Math.round(value * 100)) > 0.000001)) {
    throw new Error('Tank dimensions support up to two decimal places and must be below 100000000 cm.');
  }
  if (input.capacity > 2147483647) throw new Error('Tank capacity exceeds the supported limit.');
  return tankMasterModel.createTankNozzle({
    ...input,
    radius,
    tank,
    fuel,
    nozzles,
  });
}

export async function setTankActive(tankName: string, active: boolean): Promise<void> {
  const normalizedName = tankName.trim();
  if (!normalizedName) throw new Error('Tank name is required.');
  await tankMasterModel.setTankActive(normalizedName, active);
}
