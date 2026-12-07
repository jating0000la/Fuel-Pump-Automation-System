import { fetchPayments, fetchExpenses, fetchCurrentRates, saveProduct } from '../services/api';
import type { Product } from '@pump/shared';
import {
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import {
  fetchFuelRates,
  saveFuelRates,
  fetchContractors,
  createContractor,
  addVehicle,
  recordContractorPayment,
  issueDriverCredit,
  fetchMachines,
  savePayments,
  fetchProducts,
  fetchSalesEntries,
  saveSalesEntry,
  saveExpense,
  fetchIoclData,
  addFuelIn,
  recordNozzleReading,
  recordDip,
  fetchContractorLedger,
  recordContractorLedgerEntry,
  fetchMasterFuels,
  fetchOperationsReport,
  recordFuelTesting,
  voidIoclEntry,
  fetchCurrentShift,
  fetchTankMaster,
  createTankNozzle,
  setTankActive,
  fetchUsers,
  createManagedUser,
  updateManagedUser,
} from '../services/api';
import type {
  FuelRateEntry,
  Contractor,
  ContractorVehicle,
  ContractorPayment,
  ContractorDriverCredit,
  PaymentCollectorEntry,
  SalesEntry,
  Expense,
  FuelInRecord,
  NozzleReading,
  DipRecord,
  FuelTestingInput,
  TankNozzleInput,
  CreateUserInput,
  UpdateUserInput,
} from '@pump/shared';

// ─── Fuel Rates ───────────────────────
export function useMasterFuels() {
  return useQuery({ queryKey: ['master-fuels'], queryFn: fetchMasterFuels });
}

export function useUsers() {
  return useQuery({ queryKey: ['users'], queryFn: fetchUsers });
}

export function useCreateManagedUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateUserInput) => createManagedUser(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useUpdateManagedUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: UpdateUserInput }) => updateManagedUser(id, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useFuelRates() {
  return useQuery({ queryKey: ['fuel-rates'], queryFn: fetchFuelRates });
}

export function useSaveFuelRates() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (entries: FuelRateEntry[]) => saveFuelRates(entries),
    onSuccess: () => { qc.invalidateQueries({queryKey:['today-work']}); qc.invalidateQueries({ queryKey: ['fuel-rates'] }); qc.invalidateQueries({ queryKey: ['reports'] }); },
  });
}

// ─── Contractors ───────────────────────
export function useContractors() {
  return useQuery({ queryKey: ['contractors'], queryFn: fetchContractors });
}

export function useCreateContractor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<Contractor>) => createContractor(body),
    onSuccess: () => { qc.invalidateQueries({queryKey:['today-work']}); qc.invalidateQueries({ queryKey: ['contractors'] }); qc.invalidateQueries({ queryKey: ['contractor-ledger'] }); qc.invalidateQueries({ queryKey: ['reports'] }); },
  });
}

export function useAddVehicle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<ContractorVehicle>) => addVehicle(body),
    onSuccess: () => { qc.invalidateQueries({queryKey:['today-work']}); qc.invalidateQueries({ queryKey: ['contractors'] }); qc.invalidateQueries({ queryKey: ['contractor-ledger'] }); qc.invalidateQueries({ queryKey: ['reports'] }); },
  });
}

export function useRecordContractorPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<ContractorPayment>) => recordContractorPayment(body),
    onSuccess: () => { qc.invalidateQueries({queryKey:['today-work']}); qc.invalidateQueries({ queryKey: ['contractors'] }); qc.invalidateQueries({ queryKey: ['contractor-ledger'] }); qc.invalidateQueries({ queryKey: ['reports'] }); },
  });
}

export function useIssueDriverCredit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<ContractorDriverCredit>) => issueDriverCredit(body),
    onSuccess: () => { qc.invalidateQueries({queryKey:['today-work']}); qc.invalidateQueries({ queryKey: ['contractors'] }); qc.invalidateQueries({ queryKey: ['contractor-ledger'] }); qc.invalidateQueries({ queryKey: ['reports'] }); },
  });
}

export function useContractorLedger(contractorId?: string) {
  return useQuery({
    queryKey: ['contractor-ledger', contractorId],
    queryFn: () => fetchContractorLedger(contractorId),
  });
}

export function useRecordContractorLedgerEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Parameters<typeof recordContractorLedgerEntry>[0]) => recordContractorLedgerEntry(body),
    onSuccess: () => { qc.invalidateQueries({queryKey:['today-work']}); qc.invalidateQueries({ queryKey: ['contractor-ledger'] }); qc.invalidateQueries({ queryKey: ['contractors'] }); qc.invalidateQueries({ queryKey: ['reports'] }); },
  });
}

// ─── Payments ─────────────────────────
export function useMachines() {
  return useQuery({ queryKey: ['machines'], queryFn: fetchMachines });
}

export function useSavePayments() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (entries: PaymentCollectorEntry[]) => savePayments(entries),
    onSuccess: () => { qc.invalidateQueries({queryKey:['today-work']}); qc.invalidateQueries({ queryKey: ['payments'] }); qc.invalidateQueries({ queryKey: ['reports'] }); },
  });
}

// ─── Products & Sales ─────────────────
export function useProducts() {
  return useQuery({ queryKey: ['products'], queryFn: fetchProducts });
}

export function useSalesEntries() {
  return useQuery({ queryKey: ['sales-entries'], queryFn: fetchSalesEntries });
}

export function useSaveSalesEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<SalesEntry>) => saveSalesEntry(body),
    onSuccess: () => { qc.invalidateQueries({queryKey:['today-work']}); qc.invalidateQueries({ queryKey: ['sales-entries'] }); qc.invalidateQueries({ queryKey: ['products'] }); qc.invalidateQueries({ queryKey: ['reports'] }); },
  });
}

// ─── Expenses ─────────────────────────
export function useSaveExpense() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<Expense>) => saveExpense(body),
    onSuccess: () => {qc.invalidateQueries({queryKey:['expenses']});qc.invalidateQueries({queryKey:['reports']});qc.invalidateQueries({queryKey:['today-work']});},
  });
}

// ─── IOCL ─────────────────────────────
export function useIoclData() {
  return useQuery({ queryKey: ['iocl'], queryFn: fetchIoclData });
}

export function useAddFuelIn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<FuelInRecord>) => addFuelIn(body),
    onSuccess: () => { qc.invalidateQueries({queryKey:['today-work']}); qc.invalidateQueries({ queryKey: ['iocl'] }); qc.invalidateQueries({ queryKey: ['reports'] }); },
  });
}

export function useRecordNozzleReading() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<NozzleReading>) => recordNozzleReading(body),
    onSuccess: () => { qc.invalidateQueries({queryKey:['today-work']}); qc.invalidateQueries({ queryKey: ['iocl'] }); qc.invalidateQueries({ queryKey: ['reports'] }); },
  });
}

export function useRecordDip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<DipRecord>) => recordDip(body),
    onSuccess: () => { qc.invalidateQueries({queryKey:['today-work']}); qc.invalidateQueries({ queryKey: ['iocl'] }); qc.invalidateQueries({ queryKey: ['reports'] }); },
  });
}

export function useRecordFuelTesting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: FuelTestingInput) => recordFuelTesting(body),
    onSuccess: () => { qc.invalidateQueries({queryKey:['today-work']}); qc.invalidateQueries({ queryKey: ['iocl'] }); qc.invalidateQueries({ queryKey: ['reports'] }); },
  });
}

export function useVoidIoclEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id, reason }: { kind: 'fuel-in' | 'nozzle' | 'dip' | 'testing'; id: number; reason:string }) =>
      voidIoclEntry(kind, id, reason),
    onSuccess: () => { qc.invalidateQueries({queryKey:['today-work']});
      qc.invalidateQueries({ queryKey: ['iocl'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
    },
  });
}

export function useOperationsReport(from: string, to: string) {
  return useQuery({
    queryKey: ['reports', 'operations', from, to],
    queryFn: () => fetchOperationsReport(from, to),
    enabled: Boolean(from && to && from <= to),
  });
}

export function useCurrentShift() {
  return useQuery({
    queryKey: ['current-shift'],
    queryFn: fetchCurrentShift,
    refetchInterval: 15000,
    staleTime: 10000,
  });
}

export function useTankMaster(includeInactive = false, enabled = true) {
  return useQuery({
    queryKey: ['tank-master', includeInactive],
    queryFn: () => fetchTankMaster(includeInactive),
    enabled,
  });
}

export function useCreateTankNozzle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: TankNozzleInput) => createTankNozzle(body),
    onSuccess: () => { qc.invalidateQueries({queryKey:['today-work']});
      qc.invalidateQueries({ queryKey: ['tank-master'] });
      qc.invalidateQueries({ queryKey: ['iocl'] });
      qc.invalidateQueries({ queryKey: ['master-fuels'] });
      qc.invalidateQueries({ queryKey: ['fuel-rates'] });
      qc.invalidateQueries({ queryKey: ['contractors'] });
      qc.invalidateQueries({ queryKey: ['machines'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
    },
  });
}

export function useSetTankActive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tank, active }: { tank: string; active: boolean }) => setTankActive(tank, active),
    onSuccess: () => { qc.invalidateQueries({queryKey:['today-work']});
      qc.invalidateQueries({ queryKey: ['tank-master'] });
      qc.invalidateQueries({ queryKey: ['iocl'] });
      qc.invalidateQueries({ queryKey: ['machines'] });
      qc.invalidateQueries({ queryKey: ['master-fuels'] });
      qc.invalidateQueries({ queryKey: ['fuel-rates'] });
      qc.invalidateQueries({ queryKey: ['contractors'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
    },
  });
}

export function usePayments() { return useQuery({ queryKey: ['payments'], queryFn: fetchPayments }); }
export function useExpenses() { return useQuery({ queryKey: ['expenses'], queryFn: fetchExpenses }); }
export function useCurrentRates() { return useQuery({ queryKey: ['fuel-rates', 'current'], queryFn: fetchCurrentRates }); }
export function useSaveProduct() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ body, id }: { body: Partial<Product>; id?: number }) => saveProduct(body, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['products'] }) });
}
