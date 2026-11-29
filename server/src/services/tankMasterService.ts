import type { MasterTank, TankNozzleInput } from '@pump/shared';
import * as tankMasterModel from '../models/tankMasterModel';

export async function getTankMaster(includeInactive = false): Promise<MasterTank[]> {
  return tankMasterModel.getTankMaster(includeInactive);
}

export async function addTankNozzle(input: TankNozzleInput): Promise<MasterTank> {
  const tank = input.tank?.trim();
  const nozzle = input.nozzle?.trim();
  const fuel = input.fuel?.trim();
  const machineNo = input.machine_no?.trim();
  const values = [input.capacity, input.diameter, input.length, input.radius, input.opening_stock];
  if (!tank || !nozzle || !fuel || !machineNo || values.some((value) => !Number.isFinite(value))) {
    throw new Error('Tank, nozzle, fuel, machine number, and valid numeric details are required.');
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
  if (tank.length > 100 || nozzle.length > 50 || fuel.length > 50 || machineNo.length > 50) {
    throw new Error('One or more tank master values exceed the supported length.');
  }
  const radius = dimensionsEntered && input.radius === 0 ? input.diameter / 2 : input.radius;
  if (dimensionsEntered && radius <= 0) throw new Error('Tank radius must be positive.');
  return tankMasterModel.createTankNozzle({
    ...input,
    radius,
    tank,
    nozzle,
    fuel,
    machine_no: machineNo,
  });
}

export async function setTankActive(tankName: string, active: boolean): Promise<void> {
  const normalizedName = tankName.trim();
  if (!normalizedName) throw new Error('Tank name is required.');
  await tankMasterModel.setTankActive(normalizedName, active);
}
