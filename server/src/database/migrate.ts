import { pool } from '../config';
import { historicalFuelRateSql } from '../models/fuelRateSql';

const CREATE_TABLES = `
-- Fuel Master
CREATE TABLE IF NOT EXISTS fuel_master (
  name VARCHAR(50) PRIMARY KEY,
  display_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN DEFAULT TRUE
);

-- Application Users
CREATE TABLE IF NOT EXISTS app_users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(100) UNIQUE NOT NULL,
  name VARCHAR(100) NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('salesman', 'manager', 'admin')),
  active BOOLEAN DEFAULT TRUE,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMP DEFAULT NOW()
);
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Fuel Rates
CREATE TABLE IF NOT EXISTS fuel_rates (
  id SERIAL PRIMARY KEY,
  date DATE NOT NULL,
  fuel_name VARCHAR(50) NOT NULL,
  rate DECIMAL(10,2) NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Contractor Master
CREATE TABLE IF NOT EXISTS contractor_master (
  id VARCHAR(20) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  contact VARCHAR(15),
  email VARCHAR(100),
  company VARCHAR(100),
  address TEXT,
  gst VARCHAR(15),
  offer_per_litre DECIMAL(10,2) DEFAULT 0,
  fuel_discounts JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP DEFAULT NOW()
);
ALTER TABLE contractor_master ADD COLUMN IF NOT EXISTS fuel_discounts JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Contractor Vehicles
CREATE TABLE IF NOT EXISTS contractor_vehicles (
  id SERIAL PRIMARY KEY,
  contractor_id VARCHAR(20) REFERENCES contractor_master(id),
  contractor_name VARCHAR(100),
  vehicle_number VARCHAR(20),
  driver_name VARCHAR(100),
  driver_contact VARCHAR(15),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Contractor Payments
CREATE TABLE IF NOT EXISTS contractor_payments (
  id SERIAL PRIMARY KEY,
  contractor_id VARCHAR(20),
  contractor_name VARCHAR(100),
  shift_date DATE,
  amount DECIMAL(12,2),
  payment_mode VARCHAR(50),
  reference VARCHAR(100),
  created_at TIMESTAMP DEFAULT NOW(),
  user_email VARCHAR(100)
);

-- Contractor Driver Credits
CREATE TABLE IF NOT EXISTS contractor_driver_credit (
  id SERIAL PRIMARY KEY,
  contractor_id VARCHAR(20),
  contractor_name VARCHAR(100),
  vehicle_number VARCHAR(20),
  driver_name VARCHAR(100),
  driver_contact VARCHAR(15),
  shift_date DATE,
  credit_type VARCHAR(20),
  cash_amount DECIMAL(12,2),
  cash_remark TEXT,
  fuel_name VARCHAR(20),
  fuel_qty DECIMAL(10,2),
  fuel_rate DECIMAL(12,2),
  fuel_amount DECIMAL(12,2),
  offer_per_litre DECIMAL(10,2),
  discount_amount DECIMAL(12,2),
  final_credit_amount DECIMAL(12,2),
  user_email VARCHAR(100),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Machines
CREATE TABLE IF NOT EXISTS machines (
  id SERIAL PRIMARY KEY,
  machine_name VARCHAR(100) UNIQUE,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Payments
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  timestamp TIMESTAMP DEFAULT NOW(),
  shift_date DATE,
  machine VARCHAR(100),
  payment_mode VARCHAR(50),
  amount DECIMAL(12,2),
  reference VARCHAR(100),
  entered_by VARCHAR(100)
);

-- Products
CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100),
  pack_size VARCHAR(50)
);

-- Sales Entries
CREATE TABLE IF NOT EXISTS sales_entries (
  id SERIAL PRIMARY KEY,
  shift_date DATE,
  product_name VARCHAR(100),
  pack_size VARCHAR(50),
  quantity DECIMAL(10,2),
  amount DECIMAL(12,2),
  mode VARCHAR(50),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Expenses
CREATE TABLE IF NOT EXISTS expenses (
  id SERIAL PRIMARY KEY,
  shift_date DATE,
  category VARCHAR(100),
  description TEXT,
  amount DECIMAL(12,2),
  payment_mode VARCHAR(50),
  notes TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Master Tanks
CREATE TABLE IF NOT EXISTS master_tanks (
  id SERIAL PRIMARY KEY,
  tank VARCHAR(100),
  capacity INTEGER,
  diameter DECIMAL(10,2),
  length DECIMAL(10,2),
  radius DECIMAL(10,2),
  nozzle VARCHAR(50) UNIQUE,
  fuel VARCHAR(50),
  opening_stock INTEGER DEFAULT 0
);

ALTER TABLE master_tanks ADD COLUMN IF NOT EXISTS machine_no VARCHAR(50);
ALTER TABLE master_tanks ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

-- Fuel In
CREATE TABLE IF NOT EXISTS fuel_in (
  id SERIAL PRIMARY KEY,
  shift_date DATE,
  tank VARCHAR(100),
  fuel VARCHAR(50),
  qty DECIMAL(10,2),
  purpose VARCHAR(50),
  invoice_no VARCHAR(100),
  nozzle VARCHAR(50),
  timestamp TIMESTAMP DEFAULT NOW()
);

-- Nozzle Readings
CREATE TABLE IF NOT EXISTS nozzle_readings (
  id SERIAL PRIMARY KEY,
  shift_date DATE,
  tank VARCHAR(100),
  fuel VARCHAR(50),
  nozzle VARCHAR(50),
  current_reading DECIMAL(12,2),
  previous_reading DECIMAL(12,2) DEFAULT 0,
  sale_qty DECIMAL(12,2),
  timestamp TIMESTAMP DEFAULT NOW()
);

-- Dip Records
CREATE TABLE IF NOT EXISTS dip_records (
  id SERIAL PRIMARY KEY,
  shift_date DATE,
  tank VARCHAR(100),
  fuel VARCHAR(50),
  dip DECIMAL(5,2),
  liters DECIMAL(12,2),
  timestamp TIMESTAMP DEFAULT NOW()
);

-- Contractor Ledger
CREATE TABLE IF NOT EXISTS contractor_ledger (
  id SERIAL PRIMARY KEY,
  contractor_id VARCHAR(20) NOT NULL,
  contractor_name VARCHAR(100) NOT NULL,
  shift_date DATE NOT NULL,
  entry_type VARCHAR(10) NOT NULL CHECK (entry_type IN ('credit', 'debit')),
  category VARCHAR(20) NOT NULL CHECK (category IN ('cash', 'fuel', 'lube')),
  item_name VARCHAR(100),
  quantity DECIMAL(12,2),
  rate DECIMAL(12,2),
  amount DECIMAL(12,2) NOT NULL,
  reference VARCHAR(100),
  description TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);
ALTER TABLE contractor_ledger ADD COLUMN IF NOT EXISTS vehicle_number VARCHAR(20);
ALTER TABLE contractor_ledger ADD COLUMN IF NOT EXISTS driver_name VARCHAR(100);
ALTER TABLE contractor_ledger ADD COLUMN IF NOT EXISTS driver_contact VARCHAR(20);

-- Fuel dispensed for testing and calibration
CREATE TABLE IF NOT EXISTS fuel_testing (
  id SERIAL PRIMARY KEY,
  shift_date DATE NOT NULL,
  tank VARCHAR(100) NOT NULL,
  fuel VARCHAR(50) NOT NULL,
  nozzle VARCHAR(50) NOT NULL,
  qty DECIMAL(12,2) NOT NULL CHECK (qty > 0),
  purpose VARCHAR(200),
  timestamp TIMESTAMP DEFAULT NOW()
);

-- Product catalogue and immutable sale identity
ALTER TABLE products ADD COLUMN IF NOT EXISTS sku_code VARCHAR(50);
ALTER TABLE products ADD COLUMN IF NOT EXISTS quantity NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS rate NUMERIC(12,2) NOT NULL DEFAULT 0;
UPDATE products SET sku_code = 'SKU-' || id WHERE sku_code IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_sku ON products (sku_code);
ALTER TABLE sales_entries ADD COLUMN IF NOT EXISTS product_id INTEGER REFERENCES products(id);
ALTER TABLE sales_entries ADD COLUMN IF NOT EXISTS unit_rate NUMERIC(12,4);
UPDATE sales_entries SET unit_rate=amount/quantity WHERE unit_rate IS NULL AND quantity > 0;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS fuel_amounts JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE contractor_ledger ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE contractor_ledger ADD COLUMN IF NOT EXISTS payment_mode VARCHAR(50);
ALTER TABLE contractor_ledger ADD COLUMN IF NOT EXISTS payment_id INTEGER UNIQUE REFERENCES contractor_payments(id);

CREATE TABLE IF NOT EXISTS nozzle_reading_batches (
  request_id UUID PRIMARY KEY,
  payload_hash TEXT NOT NULL,
  shift_date DATE NOT NULL,
  shift_name VARCHAR(10) NOT NULL,
  entered_by INTEGER NOT NULL,
  saved INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE nozzle_readings ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES nozzle_reading_batches(request_id);

-- Corrections are append-only; updates and their audit records share a transaction.
CREATE TABLE IF NOT EXISTS correction_history (
  id BIGSERIAL PRIMARY KEY,
  entity_type VARCHAR(50) NOT NULL,
  entity_id VARCHAR(100) NOT NULL,
  original_value JSONB,
  corrected_value JSONB,
  actor_id INTEGER NOT NULL,
  actor_name VARCHAR(100) NOT NULL,
  reason VARCHAR(500) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_correction_entity ON correction_history(entity_type,entity_id,created_at DESC);
CREATE TABLE IF NOT EXISTS shift_closures (
  id SERIAL PRIMARY KEY,
  shift_date DATE NOT NULL,
  shift_name VARCHAR(10) NOT NULL CHECK (shift_name IN ('Day','Night')),
  snapshot JSONB NOT NULL,
  fingerprint TEXT NOT NULL,
  counted_cash NUMERIC(14,2) NOT NULL,
  notes VARCHAR(1000) NOT NULL DEFAULT '',
  closed_by INTEGER NOT NULL,
  closed_by_name VARCHAR(100) NOT NULL,
  closed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revision INTEGER NOT NULL DEFAULT 1,
  UNIQUE(shift_date,shift_name)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_fuel_rates_date ON fuel_rates(date);
CREATE INDEX IF NOT EXISTS idx_contractor_payments_cid ON contractor_payments(contractor_id);
CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(shift_date);
CREATE INDEX IF NOT EXISTS idx_sales_entries_date ON sales_entries(shift_date);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(shift_date);
CREATE INDEX IF NOT EXISTS idx_fuel_in_date ON fuel_in(shift_date);
CREATE INDEX IF NOT EXISTS idx_nozzle_readings_date ON nozzle_readings(shift_date);
CREATE INDEX IF NOT EXISTS idx_nozzle_readings_nozzle ON nozzle_readings(nozzle, shift_date);
CREATE INDEX IF NOT EXISTS idx_dip_records_date ON dip_records(shift_date);
CREATE INDEX IF NOT EXISTS idx_fuel_testing_date ON fuel_testing(shift_date);
CREATE INDEX IF NOT EXISTS idx_fuel_testing_tank_date ON fuel_testing(tank, shift_date);

ALTER TABLE payments ADD COLUMN IF NOT EXISTS shift_name VARCHAR(10);
ALTER TABLE sales_entries ADD COLUMN IF NOT EXISTS shift_name VARCHAR(10);
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS shift_name VARCHAR(10);
ALTER TABLE contractor_payments ADD COLUMN IF NOT EXISTS shift_name VARCHAR(10);
ALTER TABLE contractor_driver_credit ADD COLUMN IF NOT EXISTS shift_name VARCHAR(10);
ALTER TABLE contractor_ledger ADD COLUMN IF NOT EXISTS shift_name VARCHAR(10);
ALTER TABLE fuel_in ADD COLUMN IF NOT EXISTS shift_name VARCHAR(10);
ALTER TABLE nozzle_readings ADD COLUMN IF NOT EXISTS shift_name VARCHAR(10);
ALTER TABLE dip_records ADD COLUMN IF NOT EXISTS shift_name VARCHAR(10);
ALTER TABLE fuel_testing ADD COLUMN IF NOT EXISTS shift_name VARCHAR(10);

-- Freeze transaction prices at the original reading time/shift boundary.
-- Never reprice them on later startup/rate changes.
ALTER TABLE fuel_rates ADD COLUMN IF NOT EXISTS effective_at TIMESTAMPTZ;
UPDATE fuel_rates SET effective_at = COALESCE(created_at AT TIME ZONE current_setting('TimeZone'), (date::timestamp + INTERVAL '6 hours') AT TIME ZONE 'Asia/Kolkata') WHERE effective_at IS NULL;
ALTER TABLE fuel_rates ALTER COLUMN effective_at SET DEFAULT NOW();
ALTER TABLE fuel_rates ALTER COLUMN effective_at SET NOT NULL;
ALTER TABLE nozzle_readings ADD COLUMN IF NOT EXISTS unit_rate NUMERIC(12,4);
ALTER TABLE nozzle_readings ADD COLUMN IF NOT EXISTS fuel_rate_id INTEGER REFERENCES fuel_rates(id);
ALTER TABLE nozzle_readings ADD COLUMN IF NOT EXISTS pricing_captured_at TIMESTAMPTZ;
WITH legacy_readings AS (
  SELECT n.*, LEAST(
    COALESCE(n.timestamp AT TIME ZONE current_setting('TimeZone'), NOW()),
    ((n.shift_date::timestamp + CASE WHEN COALESCE(n.shift_name,'Day')='Night' THEN INTERVAL '30 hours' ELSE INTERVAL '18 hours' END) AT TIME ZONE 'Asia/Kolkata') - INTERVAL '1 millisecond'
  ) AS pricing_cutoff FROM nozzle_readings n WHERE n.pricing_captured_at IS NULL
), legacy_prices AS (
  SELECT n.id, r.id AS rate_id, r.rate FROM legacy_readings n
  LEFT JOIN LATERAL (
    SELECT r.id, ${historicalFuelRateSql('n.pricing_cutoff')} AS rate FROM fuel_rates r WHERE fuel_name=n.fuel AND date<=n.shift_date
      AND (created_at IS NULL OR n.timestamp IS NULL OR created_at<=n.timestamp)
      AND effective_at <= n.pricing_cutoff
    ORDER BY date DESC,effective_at DESC,id DESC LIMIT 1
  ) r ON TRUE WHERE n.pricing_captured_at IS NULL
)
UPDATE nozzle_readings n SET unit_rate=p.rate, fuel_rate_id=p.rate_id, pricing_captured_at=NOW()
FROM legacy_prices p WHERE n.id=p.id;
ALTER TABLE contractor_ledger ADD COLUMN IF NOT EXISTS gross_rate NUMERIC(12,4);
ALTER TABLE contractor_ledger ADD COLUMN IF NOT EXISTS discount_per_litre NUMERIC(12,4);
UPDATE contractor_ledger SET discount_per_litre=discount_amount/quantity,
  gross_rate=rate+discount_amount/quantity
WHERE entry_type='credit' AND category='fuel' AND quantity>0 AND rate IS NOT NULL AND discount_per_litre IS NULL;
CREATE INDEX IF NOT EXISTS idx_fuel_rates_effective ON fuel_rates(fuel_name,date DESC,effective_at DESC,id DESC);
INSERT INTO contractor_ledger
(contractor_id, contractor_name, shift_date, shift_name, entry_type, category, amount, reference, payment_mode, payment_id, created_at)
SELECT contractor_id, contractor_name, shift_date, shift_name, 'debit', 'cash', amount, reference, payment_mode, id, created_at
FROM contractor_payments WHERE contractor_id IS NOT NULL AND shift_date IS NOT NULL AND amount > 0
ON CONFLICT (payment_id) DO NOTHING;
`;

export async function runMigrations(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query(CREATE_TABLES);
    await client.query(`
      UPDATE dip_records AS dip
      SET liters = ROUND(((
        tank.length * (
          POWER(tank.radius, 2) * ACOS(GREATEST(-1.0, LEAST(1.0,
            (tank.radius - LEAST(dip.dip / 10.0, 2 * tank.radius)) / tank.radius
          )))
          - (tank.radius - LEAST(dip.dip / 10.0, 2 * tank.radius))
            * SQRT(GREATEST(0.0,
              2 * tank.radius * LEAST(dip.dip / 10.0, 2 * tank.radius)
              - POWER(LEAST(dip.dip / 10.0, 2 * tank.radius), 2)
            ))
        )
      ) / 1000.0)::numeric, 2)
      FROM (
        SELECT tank, MAX(radius) AS radius, MAX(length) AS length
        FROM master_tanks
        GROUP BY tank
      ) AS tank
      WHERE dip.tank = tank.tank AND tank.radius > 0 AND tank.length > 0
    `);
    console.log('[migrate] All tables ensured');
  } finally {
    client.release();
  }
}

// Run directly
if (require.main === module) {
  runMigrations()
    .then(() => {
      console.log('[migrate] Migration complete');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[migrate] Migration failed:', err);
      process.exit(1);
    });
}
