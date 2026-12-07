import axios from 'axios';
import type {
  ApiResponse,
  FuelRateRecord,
  FuelRateEntry,
  Contractor,
  ContractorVehicle,
  ContractorPayment,
  ContractorDriverCredit,
  PaymentCollectorEntry,
  Product,
  SalesEntry,
  Expense,
  MasterTank,
  FuelInRecord,
  NozzleReading,
  DipRecord,
  LoginRequest,
  LoginResponse,
  AuthUser,
  ContractorLedgerEntry,
  ContractorLedgerSummary,
  FuelTestingRecord,
  OperationsReport,
  CurrentShiftContext,
  FuelTestingInput,
  TankNozzleInput,
  CreateUserInput,
  ManagedUser,
  UpdateUserInput,
} from '@pump/shared';

const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('pump_auth_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('pump_auth_token');
    }
    error.message = error.response?.data?.error || error.message;
    return Promise.reject(error);
  },
);

export async function login(body: LoginRequest): Promise<LoginResponse> {
  const res = await api.post<ApiResponse<LoginResponse>>('/auth/login', body);
  if (!res.data.data) throw new Error(res.data.error || 'Login failed');
  return res.data.data;
}

export async function fetchCurrentUser(): Promise<AuthUser> {
  const res = await api.get<ApiResponse<AuthUser>>('/auth/me');
  if (!res.data.data) throw new Error('Session expired');
  return res.data.data;
}

export async function fetchUsers(): Promise<ManagedUser[]> {
  const res = await api.get<ApiResponse<{ users: ManagedUser[] }>>('/users');
  return res.data.data?.users ?? [];
}

export async function createManagedUser(body: CreateUserInput): Promise<ManagedUser> {
  const res = await api.post<ApiResponse<{ user: ManagedUser }>>('/users', body);
  if (!res.data.data?.user) throw new Error(res.data.error || 'Unable to create user');
  return res.data.data.user;
}

export async function updateManagedUser(id: number, body: UpdateUserInput): Promise<ManagedUser> {
  const res = await api.patch<ApiResponse<{ user: ManagedUser }>>(`/users/${id}`, body);
  if (!res.data.data?.user) throw new Error(res.data.error || 'Unable to update user');
  return res.data.data.user;
}

export async function fetchMasterFuels(): Promise<string[]> {
  const res = await api.get<ApiResponse<{ fuels: string[] }>>('/master/fuels');
  return res.data.data?.fuels ?? [];
}

export async function fetchTankMaster(includeInactive = false): Promise<MasterTank[]> {
  const res = await api.get<ApiResponse<{ tanks: MasterTank[] }>>('/master/tanks', {
    params: includeInactive ? { includeInactive: 'true' } : undefined,
  });
  return res.data.data?.tanks ?? [];
}

export async function createTankNozzle(body: TankNozzleInput): Promise<MasterTank[]> {
  const res = await api.post<ApiResponse<{ tanks: MasterTank[] }>>('/master/tanks', body);
  if (!res.data.data?.tanks) throw new Error(res.data.error || 'Unable to add tank nozzles');
  return res.data.data.tanks;
}

export async function setTankActive(tank: string, active: boolean): Promise<void> {
  await api.patch(`/master/tanks/${encodeURIComponent(tank)}/active`, { active });
}

// ──────────────────────────────────────
// Fuel Rates
// ──────────────────────────────────────
export async function fetchFuelRates(): Promise<FuelRateRecord[]> {
  const res = await api.get<ApiResponse<{ rates: FuelRateRecord[] }>>('/fuel-rates');
  return res.data.data?.rates ?? [];
}

export async function saveFuelRates(entries: FuelRateEntry[]): Promise<number> {
  const res = await api.post<ApiResponse<{ saved: number }>>('/fuel-rates', { entries });
  return res.data.data?.saved ?? 0;
}

// ──────────────────────────────────────
// Contractors
// ──────────────────────────────────────
export interface ContractorData {
  contractors: Contractor[];
  vehicles: ContractorVehicle[];
  payments: ContractorPayment[];
  driverCredits: ContractorDriverCredit[];
}

export async function fetchContractors(): Promise<ContractorData> {
  const res = await api.get<ApiResponse<ContractorData>>('/contractors');
  const data = res.data.data;
  return {
    contractors: data?.contractors ?? [],
    vehicles: data?.vehicles ?? [],
    payments: data?.payments ?? [],
    driverCredits: data?.driverCredits ?? [],
  };
}

export async function createContractor(body: Partial<Contractor>): Promise<string> {
  const res = await api.post<ApiResponse<{ id: string }>>('/contractors', { ...body, fuelDiscounts: body.fuel_discounts });
  return res.data.data?.id ?? '';
}

export async function addVehicle(body: Partial<ContractorVehicle>): Promise<void> {
  await api.post('/contractors/vehicles', { contractorId: body.contractor_id, vehicleNumber: body.vehicle_number, driverName: body.driver_name, driverContact: body.driver_contact });
}

export async function recordContractorPayment(body: Partial<ContractorPayment>): Promise<void> {
  await api.post('/contractors/payments', { contractorId: body.contractor_id, amount: body.amount, paymentMode: body.payment_mode, reference: body.reference });
}

export async function fetchContractorLedger(contractorId?: string): Promise<{
  entries: ContractorLedgerEntry[];
  summaries: ContractorLedgerSummary[];
}> {
  const params = contractorId ? { contractorId } : undefined;
  const res = await api.get<ApiResponse<{
    entries: ContractorLedgerEntry[];
    summaries: ContractorLedgerSummary[];
  }>>('/contractors/ledger', { params });
  return res.data.data ?? { entries: [], summaries: [] };
}

export async function recordContractorLedgerEntry(
  body: {
    contractorId: string;
    contractorName: string;
    shiftDate: string;
    entryType: 'credit' | 'debit';
    vehicleNumber?: string;
    driverName?: string;
    driverContact?: string;
    category: 'cash' | 'fuel' | 'lube';
    itemName?: string;
    quantity?: number;
    rate?: number;
    amount: number;
    reference?: string;
    description?: string;
    paidAmount?: number;
    paymentMode?: string;
  },
): Promise<void> {
  await api.post('/contractors/ledger', { ...body, fuelName: body.category === 'fuel' ? body.itemName : undefined });
}

export async function issueDriverCredit(body: Partial<ContractorDriverCredit>): Promise<void> {
  await api.post('/contractors/driver-credits', body);
}

// ──────────────────────────────────────
// Payments
// ──────────────────────────────────────
export async function fetchMachines(): Promise<{ id: string; name: string }[]> {
  const res = await api.get<ApiResponse<{ machines: string[] }>>('/payments/machines');
  return (res.data.data?.machines ?? []).map((name) => ({ id: name, name }));
}

export async function savePayments(entries: PaymentCollectorEntry[]): Promise<number> {
  const res = await api.post<ApiResponse<{ saved: number }>>('/payments', { entries });
  return res.data.data?.saved ?? 0;
}

// ──────────────────────────────────────
// Products & Sales
// ──────────────────────────────────────
export async function fetchProducts(): Promise<Product[]> {
  const res = await api.get<ApiResponse<{ products: Product[] }>>('/products');
  return res.data.data?.products ?? [];
}

export async function fetchSalesEntries(): Promise<SalesEntry[]> {
  const res = await api.get<ApiResponse<{ entries: SalesEntry[] }>>('/products/entries');
  return res.data.data?.entries ?? [];
}

export async function saveSalesEntry(body: Partial<SalesEntry>): Promise<void> {
  await api.post('/products/entries', body);
}

// ──────────────────────────────────────
// Expenses
// ──────────────────────────────────────
export async function saveExpense(body: Partial<Expense>): Promise<void> {
  await api.post('/expenses', body);
}

// ──────────────────────────────────────
// IOCL
// ──────────────────────────────────────
export interface IoclData {
  tanks: MasterTank[];
  fuelIn: FuelInRecord[];
  nozzleReadings: NozzleReading[];
  dipRecords: DipRecord[];
  fuelTesting: FuelTestingRecord[];
}

export async function fetchIoclData(): Promise<IoclData> {
  const res = await api.get<ApiResponse<IoclData>>('/iocl');
  return res.data.data ?? { tanks: [], fuelIn: [], nozzleReadings: [], dipRecords: [], fuelTesting: [] };
}

export async function addFuelIn(body: Partial<FuelInRecord>): Promise<void> {
  await api.post('/iocl/fuel-in', body);
}

export async function recordNozzleReading(body: Partial<NozzleReading>): Promise<void> {
  await api.post('/iocl/nozzle-reading', body);
}

export async function recordDip(body: Partial<DipRecord>): Promise<number> {
  const res = await api.post<ApiResponse<{ liters: number }>>('/iocl/dip', body);
  return res.data.data?.liters ?? 0;
}

export async function recordFuelTesting(body: FuelTestingInput): Promise<void> {
  await api.post('/iocl/testing', body);
}

export async function voidIoclEntry(kind: 'fuel-in' | 'nozzle' | 'dip' | 'testing', id: number, reason:string): Promise<void> {
  await api.post(`/iocl/void/${kind}`, { id, reason });
}

export async function fetchOperationsReport(from: string, to: string): Promise<OperationsReport> {
  const res = await api.get<ApiResponse<OperationsReport>>('/reports/operations', { params: { from, to } });
  return res.data.data!;
}

export async function fetchCurrentShift(): Promise<CurrentShiftContext> {
  const res = await api.get<ApiResponse<CurrentShiftContext>>('/shift/current');
  if (!res.data.data) throw new Error(res.data.error || 'Unable to load current shift');
  return res.data.data;
}

export async function fetchPayments(): Promise<import('@pump/shared').PaymentEntry[]> {
  return (await api.get('/payments')).data.data?.entries ?? [];
}
export async function fetchExpenses(): Promise<Expense[]> {
  return (await api.get('/expenses')).data.data?.expenses ?? [];
}
export async function fetchCurrentRates(): Promise<Record<string, { rate: number; date: string }>> {
  return (await api.get('/fuel-rates')).data.data?.currentRates ?? {};
}
export async function saveProduct(body: Partial<Product>, id?: number): Promise<Product> {
  const response = id ? await api.patch(`/products/${id}`, body) : await api.post('/products', body);
  return response.data.data.product;
}
export async function correctRecord(path: string, body: Record<string, unknown>): Promise<void> {
  const payload = path.startsWith('/iocl/dip/') && typeof body.dip === 'number'
    ? { ...body, dip: body.dip * 10 }
    : body;
  await api.patch(path, payload);
}

export async function fetchCorrectionHistory(path?:string,page?:string):Promise<import('@pump/shared').CorrectionHistoryEntry[]> {
  return (await api.get('/audit',{params:path ? {path} : page ? {page} : undefined})).data.data.entries;
}
export async function fetchReconciliation(date:string,shift:string):Promise<import('@pump/shared').ShiftReconciliation> {
  return (await api.get('/reports/reconciliation',{params:{date,shift}})).data.data;
}
export async function closeReconciledShift(body:{date:string;shift:string;opening_cash:number;counted_cash:number;notes:string;fingerprint:string}):Promise<import('@pump/shared').ShiftReconciliation> {
  return (await api.post('/reports/reconciliation/close',body)).data.data;
}

export async function fetchTodayWork():Promise<import('@pump/shared').TodayWork> {
  return (await api.get('/work/today')).data.data;
}
export async function fetchNozzleBatchContext(date:string,shift:string):Promise<import('@pump/shared').NozzleBatchContext> {
  return (await api.get('/iocl/nozzle-batch/context',{params:{date,shift}})).data.data;
}
export async function saveNozzleBatch(body:import('@pump/shared').NozzleBatchInput):Promise<{saved:number;replayed:boolean}> {
  return (await api.post('/iocl/nozzle-batch',body)).data.data;
}
