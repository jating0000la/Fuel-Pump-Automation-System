// Shared domain types — used by both server and client

export type UserRole = 'salesman' | 'manager' | 'admin';
export type ShiftName = 'Day' | 'Night';
export type AppPage = 'payments' | 'fuel-rates' | 'contractors' | 'products' | 'expenses' | 'iocl' | 'reports' | 'users';

export interface CurrentShiftContext {
  shiftDate: string;
  shiftName: ShiftName;
  timezone: string;
}

export interface AuthUser {
  id: number;
  username: string;
  name: string;
  role: UserRole;
  permissions?: AppPage[];
}

export interface ManagedUser extends AuthUser {
  active: boolean;
  created_at: string;
}

export interface CreateUserInput {
  username: string;
  name: string;
  password: string;
  role: UserRole;
  permissions: AppPage[];
}

export interface UpdateUserInput {
  name?: string;
  password?: string;
  role?: UserRole;
  permissions?: AppPage[];
  active?: boolean;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

// ── Fuel Rates ──────────────────────────────────────────────────

export interface FuelRateRecord {
  id: number;
  date: string;
  fuel_name: string;
  rate: number;
  created_at: string;
  effective_at?: string;
}

export interface FuelRateEntry {
  fuelName: string;
  rate: number;
  date: string;
}

export interface FuelRatesResponse {
  rates: FuelRateRecord[];
  currentRates: Record<string, { rate: number; date: string }>;
  serverTime: string;
}

// ── Contractors ─────────────────────────────────────────────────

export interface Contractor {
  id: string;
  name: string;
  contact: string;
  email: string | null;
  company: string | null;
  address: string | null;
  gst: string | null;
  offer_per_litre: number;
  fuel_discounts: Record<string, number>;
  created_at: string;
}

export interface ContractorFuelDiscount {
  fuel_name: string;
  discount_per_litre: number;
}

export interface ContractorVehicle {
  id: number;
  contractor_id: string;
  contractor_name: string;
  vehicle_number: string;
  driver_name: string;
  driver_contact: string;
  created_at: string;
}

export interface ContractorPayment {
  id: number;
  contractor_id: string;
  contractor_name: string;
  shift_date: string;
  shift_name?: ShiftName | null;
  amount: number;
  payment_mode: string;
  reference: string | null;
  created_at: string;
  user_email: string | null;
}

export type LedgerEntryType = 'credit' | 'debit';
export type LedgerCategory = 'cash' | 'fuel' | 'lube';

export interface ContractorLedgerEntry {
  id: number;
  contractor_id: string;
  contractor_name: string;
  shift_date: string;
  shift_name?: ShiftName | null;
  entry_type: LedgerEntryType;
  vehicle_number: string | null;
  driver_name: string | null;
  driver_contact: string | null;
  category: LedgerCategory;
  item_name: string | null;
  quantity: number | null;
  rate: number | null;
  amount: number;
  reference: string | null;
  description: string | null;
  discount_amount?: number;
  gross_rate?: number | null;
  discount_per_litre?: number | null;
  payment_mode?: string | null;
  payment_id?: number | null;
  balance?: number;
  created_at: string;
}

export interface ContractorLedgerSummary {
  contractor_id: string;
  contractor_name: string;
  credit: number;
  debit: number;
  balance: number;
}

export type CreditType = 'cash' | 'fuel' | 'both';

export interface ContractorDriverCredit {
  id: number;
  contractor_id: string;
  contractor_name: string;
  vehicle_number: string;
  driver_name: string;
  driver_contact: string;
  shift_date: string;
  shift_name?: ShiftName | null;
  credit_type: CreditType;
  cash_amount: number | null;
  cash_remark: string | null;
  fuel_name: string | null;
  fuel_qty: number | null;
  fuel_rate: number | null;
  fuel_amount: number | null;
  offer_per_litre: number | null;
  discount_amount: number | null;
  final_credit_amount: number | null;
  user_email: string | null;
  created_at: string;
}

export interface ContractorsResponse {
  payments: ContractorPayment[];
  contractors: Contractor[];
  vehicles: ContractorVehicle[];
  fuelNames: string[];
}

// ── Payments ───────────────────────────────────────────────────

export type PaymentMode = 'cash' | 'upi' | 'fleet_card' | 'bank_card' | 'bank_transfer' | 'others';

export interface PaymentEntry {
  id: number;
  timestamp: string;
  shift_date: string;
  shift_name?: ShiftName | null;
  machine: string;
  payment_mode: PaymentMode;
  amount: number;
  reference: string | null;
  entered_by: string | null;
  fuel_amounts?: Record<string, number>;
}

export interface PaymentCollectorEntry {
  shift_date: string;
  shift_name?: ShiftName | null;
  machine: string;
  mode: PaymentMode;
  amount: number;
  reference?: string;
  entered_by?: string;
  fuel_amounts?: Record<string, number>;
}

// ── Products ────────────────────────────────────────────────────

export interface Product {
  id: number;
  name: string;
  pack_size: string;
  sku_code: string;
  quantity: number;
  rate: number;
}

export interface SalesEntry {
  id: number;
  product_id?: number;
  unit_rate?: number;
  shift_date: string;
  shift_name?: ShiftName | null;
  product_name: string;
  pack_size: string;
  quantity: number;
  amount: number;
  mode: string;
  created_at: string;
}

export interface SalesEntryInput {
  shift_date: string;
  shift_name?: ShiftName | null;
  product_name: string;
  pack_size: string;
  qty: number;
  amount: number;
  mode: string;
}

// ── Expenses ────────────────────────────────────────────────────

export interface Expense {
  id: number;
  shift_date: string;
  shift_name?: ShiftName | null;
  category: string;
  description: string;
  amount: number;
  payment_mode: string;
  notes: string | null;
  created_at: string;
}

export interface ExpenseInput {
  shift_date: string;
  shift_name?: ShiftName | null;
  category: string;
  description: string;
  amount: number;
  payment_mode: string;
  notes?: string;
}

// ── IOCL / Fuel Plant ───────────────────────────────────────────

export interface MasterTank {
  id: number;
  tank: string;
  capacity: number;
  diameter: number;
  length: number;
  radius: number;
  nozzle: string;
  fuel: string;
  machine_no: string | null;
  opening_stock: number;
  active: boolean;
}

export interface TankNozzleInput {
  tank: string;
  capacity: number;
  diameter: number;
  length: number;
  radius: number;
  fuel: string;
  opening_stock: number;
  nozzles: { nozzle: string; machine_no: string }[];
}

export interface FuelInRecord {
  id: number;
  shift_date: string;
  shift_name?: ShiftName | null;
  tank: string;
  fuel: string;
  qty: number;
  purpose: string | null;
  invoice_no: string | null;
  nozzle: string | null;
  timestamp: string;
}

export interface FuelInInput {
  shift_date: string;
  shift_name?: ShiftName | null;
  tank: string;
  fuel: string;
  qty: number;
  purpose?: string;
  invoice_no?: string;
  nozzle?: string;
}

export interface NozzleReading {
  id: number;
  shift_date: string;
  shift_name?: ShiftName | null;
  tank: string;
  fuel: string;
  nozzle: string;
  current_reading: number;
  previous_reading: number;
  sale_qty: number;
  unit_rate: number | null;
  fuel_rate_id?: number | null;
  pricing_captured_at?: string | null;
  timestamp: string;
}

export interface NozzleReadingInput {
  shift_date: string;
  shift_name?: ShiftName | null;
  tank: string;
  fuel: string;
  nozzle: string;
  current_reading: number;
}

export interface DipRecord {
  id: number;
  shift_date: string;
  shift_name?: ShiftName | null;
  tank: string;
  fuel: string;
  dip: number;
  liters: number;
  timestamp: string;
}

export interface DipInput {
  shift_date: string;
  shift_name?: ShiftName | null;
  tank: string;
  fuel: string;
  dip: number;
}

export interface IoclResponse {
  tanks: MasterTank[];
  fuelIn: FuelInRecord[];
  nozzleReadings: NozzleReading[];
  dipRecords: DipRecord[];
  fuelTesting: FuelTestingRecord[];
}

export interface FuelTestingRecord {
  id: number;
  shift_date: string;
  shift_name?: ShiftName | null;
  tank: string;
  fuel: string;
  nozzle: string;
  qty: number;
  purpose: string | null;
  timestamp: string;
}

export interface FuelTestingInput {
  shift_date: string;
  shift_name?: ShiftName | null;
  nozzle: string;
  qty: number;
  purpose?: string;
}

export interface TankStockReport {
  tank: string;
  fuel: string;
  active: boolean;
  capacity: number;
  opening_stock: number;
  received: number;
  sales: number;
  testing: number;
  closing_stock: number;
  dip_liters: number | null;
  dip_date: string | null;
  closing_dip_gap: number | null;
}

export interface ContractorCreditReport {
  contractor_id: string;
  contractor_name: string;
  opening_balance: number;
  credit_issued: number;
  payments_received: number;
  closing_balance: number;
}

export interface OperationsReport {
  from: string;
  to: string;
  tankStocks: TankStockReport[];
  totalSales: {
    fuelLiters: number;
    fuelAmount: number;
    unpricedFuelLiters: number;
    productAmount: number;
    totalAmount: number;
    avgFuelRate: number;
  };
  totalTestingLiters: number;
  creditSales: {
    issued: number;
    collected: number;
    outstanding: number;
    contractors: ContractorCreditReport[];
    creditFuelAmount: number;
    creditLubeAmount: number;
    creditCashIssued: number;
  };
  collectedPayments: {
    cash: number;
    upi: number;
    fleet_card: number;
    bank_card: number;
    bank_transfer: number;
    others: number;
    total: number;
  };
}

// ── Generic API Envelope ────────────────────────────────────────

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface CorrectionHistoryEntry {
  id:string; entity_type:string; entity_id:string; original_value:Record<string,unknown>|null; corrected_value:Record<string,unknown>|null;
  actor_id:number; actor_name:string; reason:string; created_at:string;
}
export interface ShiftClosure {
  id:number; shift_date:string; shift_name:ShiftName; snapshot:Record<string,unknown>; fingerprint:string; counted_cash:number; notes:string;
  closed_by:number; closed_by_name:string; closed_at:string; revision:number;
}
export interface ShiftReconciliation {
  date:string; shift:ShiftName; fuelSales:number; productSales:number; discounts:number; fuelCredit:number; lubeCredit:number; cashIssued:number;
  expectedFuelCollections:number; actualFuelCollections:number; collectionDifference:number; expenses:number; cashExpenses:number;
  expectedCashWithoutFloat:number; contractorPayments:number; paymentsByMode:Record<string,number>; unpricedLiters:number; unassignedRecords:number;
  fingerprint:string; closure:ShiftClosure|null; status:'open'|'closed'|'needs_review';
}

export interface NozzleBatchRow {
  nozzle:string; tank:string; fuel:string; machine:string|null; previous:number; rate:number|null; recorded:boolean;
}
export interface NozzleBatchContext { date:string; shift:ShiftName; rows:NozzleBatchRow[]; }
export interface NozzleBatchInput {
  requestId:string; date:string; shift:ShiftName;
  entries:{nozzle:string; current:number; expectedPrevious:number}[];
}
export interface TodayWork {
  shift:CurrentShiftContext;
  missingReadings:{nozzle:string;tank:string;fuel:string;machine:string|null}[];
  missingRates:string[];
  reviews:{date:string;shift:ShiftName;status:'open'|'needs_review'}[];
}
