# API Specification

> Current implementation reference: [Detailed Technical Architecture](TECHNICAL_ARCHITECTURE.md#appendix-a-complete-api-catalogue). The earlier notes below may not include the latest workflows or schema changes.

All endpoints are prefixed with `/api`. Every response uses the standard envelope:

```typescript
interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}
```

---

## Fuel Rates

### GET `/api/fuel-rates`
Returns recent rate history and currently effective rates (6 AM IST rule).

**Response:**
```typescript
{
  rates: FuelRateRecord[];
  currentRates: Record<string, { rate: number; date: string }>;
  serverTime: string;
}
```

### POST `/api/fuel-rates`
Set new rates for one or more fuels.
```typescript
// Request
{ entries: { fuelName: string; rate: number; date: string }[] }
// Response
{ saved: number }
```

### GET `/api/fuel-rates/current/:fuelName`
Get the effective rate for a specific fuel.

---

## Contractors

### GET `/api/contractors`
Returns all contractors, their vehicles, and available fuel names.

### POST `/api/contractors`
Register a new contractor. ID auto-generated as `CON0001`.
```typescript
{ name, contact, email?, company?, address?, gst?, offerPerLitre? }
```

### POST `/api/contractors/vehicles`
Register a vehicle under a contractor.
```typescript
{ contractorId, contractorName, vehicleNumber, driverName, driverContact }
```

### POST `/api/contractors/payments`
Record a payment from a contractor.
```typescript
{ contractorId, contractorName, shiftDate, amount, paymentMode, reference?, userEmail? }
```

### POST `/api/contractors/driver-credits`
Issue a driver credit (cash, fuel, or both).
```typescript
{
  contractorId, contractorName, vehicleNumber, driverName, driverContact,
  shiftDate, creditType, cashAmount?, cashRemark?,
  fuelName?, fuelQty?, fuelRate?, fuelAmount?,
  discountRate?, discountAmount?, finalCreditAmount?, userEmail?
}
```

---

## Payments

### GET `/api/payments/machines`
List all registered machine names.

### POST `/api/payments`
Save one or more payment collector entries.
```typescript
{
  entries: { shiftDate, machine, mode, amount, reference?, enteredBy? }[]
}
```

---

## Products

### GET `/api/products`
List product master with pack sizes.

### GET `/api/products/entries`
List recent sales entries (max 200, newest first).

### POST `/api/products/entries`
Save a product sales entry.
```typescript
{ shiftDate, productName, packSize, qty, amount, mode }
```

---

## Expenses

### GET `/api/expenses/categories`
List expense category names.

### POST `/api/expenses`
Save an expense record.
```typescript
{ shiftDate, category, description, amount, paymentMode, notes? }
```

---

## IOCL

### GET `/api/iocl`
Returns master tank data (tanks + nozzles) and recent records.

### POST `/api/iocl/fuel-in`
Add fuel to a tank. Validates the tank capacity. The server assigns the current
operational shift date; `opening_stock` remains the baseline used for stock
calculations.

### POST `/api/iocl/nozzle-reading`
Record a nozzle reading. Auto-calculates sale qty vs previous reading.

### POST `/api/iocl/dip`
Record a tank DIP. Calculates litres via trigonometric formula:
```
V = L × [r² × arccos((r−d)/r) − (r−d) × √(2rd − d²)] / 1000
```
where `r` = radius, `d` = dip, `L` = length.

## Tank and nozzle master

### GET `/api/master/tanks`
Returns active tank/nozzle rows. Admins may pass `?includeInactive=true` to
include archived rows.

### POST `/api/master/tanks`
Admin only. Adds a tank or a nozzle to an existing tank.
```typescript
{
  tank, capacity, diameter, length, radius, nozzle, fuel,
  machine_no, opening_stock
}
```
Nozzles belonging to the same tank must share capacity, dimensions, fuel, and
opening stock. Fuel and machine options are synchronized from active tanks.

### PATCH `/api/master/tanks/:tankName/status`
Admin only. Soft-archives or restores every nozzle belonging to the tank.
```typescript
{ active: boolean }
```
Archiving preserves historical transactions and removes the tank from new-entry
choices and active fuel/machine options.
