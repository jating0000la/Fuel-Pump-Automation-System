# Database Schema

> Current implementation reference: [Detailed Technical Architecture](TECHNICAL_ARCHITECTURE.md#appendix-c-complete-database-dictionary). The earlier notes below may not include the latest workflows or schema changes.

All tables live in the `pump_system` PostgreSQL database. Tables are created automatically by the migration runner on first server start.

## fuel_rates

| Column      | Type         | Notes                         |
|-------------|--------------|-------------------------------|
| id          | SERIAL PK    | Auto-increment                |
| date        | DATE         | Effective date                |
| fuel_name   | VARCHAR(50)  | MS, XP100, XG, XP95, HSD, CNG |
| rate        | DECIMAL(10,2)| Price per litre               |
| created_at  | TIMESTAMP    | Default NOW()                 |

**Business rule:** Rates before 6 AM IST use the previous day's effective date.

## contractor_master

| Column           | Type          | Notes                        |
|------------------|---------------|------------------------------|
| id               | VARCHAR(20) PK| Format: CON0001              |
| name             | VARCHAR(100)  |                              |
| contact          | VARCHAR(15)   | Phone                        |
| email            | VARCHAR(100)  |                              |
| company          | VARCHAR(100)  |                              |
| address          | TEXT          |                              |
| gst              | VARCHAR(15)   | GST number                   |
| offer_per_litre  | DECIMAL(10,2) | Discount offered per litre   |
| created_at       | TIMESTAMP     | Default NOW()                |

## contractor_vehicles

| Column          | Type         | Notes                        |
|-----------------|--------------|------------------------------|
| id              | SERIAL PK    |                              |
| contractor_id   | VARCHAR(20)  | FK → contractor_master.id    |
| contractor_name | VARCHAR(100) | Denormalised for convenience |
| vehicle_number  | VARCHAR(20)  | Upper-cased                  |
| driver_name     | VARCHAR(100) |                              |
| driver_contact  | VARCHAR(15)  |                              |
| created_at      | TIMESTAMP    | Default NOW()                |

## contractor_payments

| Column          | Type          | Notes           |
|-----------------|---------------|-----------------|
| id              | SERIAL PK     |                 |
| contractor_id   | VARCHAR(20)   |                 |
| contractor_name | VARCHAR(100)  |                 |
| shift_date      | DATE          |                 |
| amount          | DECIMAL(12,2) |                 |
| payment_mode    | VARCHAR(50)   |                 |
| reference       | VARCHAR(100)  |                 |
| created_at      | TIMESTAMP     | Default NOW()   |
| user_email      | VARCHAR(100)  |                 |

## contractor_driver_credit

| Column               | Type          | Notes                          |
|----------------------|---------------|--------------------------------|
| id                   | SERIAL PK     |                                |
| contractor_id        | VARCHAR(20)   |                                |
| contractor_name      | VARCHAR(100)  |                                |
| vehicle_number       | VARCHAR(20)   |                                |
| driver_name          | VARCHAR(100)  |                                |
| driver_contact       | VARCHAR(15)   |                                |
| shift_date           | DATE          |                                |
| credit_type          | VARCHAR(20)   | cash, fuel, both               |
| cash_amount          | DECIMAL(12,2) |                                |
| cash_remark          | TEXT          |                                |
| fuel_name            | VARCHAR(20)   |                                |
| fuel_qty             | DECIMAL(10,2) |                                |
| fuel_rate            | DECIMAL(12,2) |                                |
| fuel_amount          | DECIMAL(12,2) |                                |
| offer_per_litre      | DECIMAL(10,2) |                                |
| discount_amount      | DECIMAL(12,2) |                                |
| final_credit_amount  | DECIMAL(12,2) |                                |
| user_email           | VARCHAR(100)  |                                |
| created_at           | TIMESTAMP     | Default NOW()                  |

## machines

| Column       | Type         | Notes           |
|--------------|--------------|-----------------|
| id           | SERIAL PK    |                 |
| machine_name | VARCHAR(100) | UNIQUE          |
| created_at   | TIMESTAMP    | Default NOW()   |

## payments

| Column       | Type          | Notes                              |
|--------------|---------------|------------------------------------|
| id           | SERIAL PK     |                                    |
| timestamp    | TIMESTAMP     | Default NOW()                      |
| shift_date   | DATE          |                                    |
| machine      | VARCHAR(100)  |                                    |
| payment_mode | VARCHAR(50)   | cash, upi, fleet_card, others      |
| amount       | DECIMAL(12,2) |                                    |
| reference    | VARCHAR(100)  |                                    |
| entered_by   | VARCHAR(100)  |                                    |

## products

| Column    | Type         | Notes |
|-----------|--------------|-------|
| id        | SERIAL PK    |       |
| name      | VARCHAR(100) |       |
| pack_size | VARCHAR(50)  |       |

## sales_entries

| Column       | Type          | Notes |
|--------------|---------------|-------|
| id           | SERIAL PK     |       |
| shift_date   | DATE          |       |
| product_name | VARCHAR(100)  |       |
| pack_size    | VARCHAR(50)   |       |
| quantity     | DECIMAL(10,2) |       |
| amount       | DECIMAL(12,2) |       |
| mode         | VARCHAR(50)   |       |
| created_at   | TIMESTAMP     |       |

## expenses

| Column       | Type          | Notes |
|--------------|---------------|-------|
| id           | SERIAL PK     |       |
| shift_date   | DATE          |       |
| category     | VARCHAR(100)  |       |
| description  | TEXT          |       |
| amount       | DECIMAL(12,2) |       |
| payment_mode | VARCHAR(50)   |       |
| notes        | TEXT          |       |
| created_at   | TIMESTAMP     |       |

## master_tanks

| Column        | Type          | Notes                                             |
|---------------|---------------|---------------------------------------------------|
| id            | SERIAL PK     |                                                   |
| tank          | VARCHAR(100)  | e.g. "MS Tank 1"; groups its nozzles              |
| capacity      | INTEGER       | Max litres; same for every nozzle on a tank       |
| diameter      | DECIMAL(10,2) | cm                                                |
| length        | DECIMAL(10,2) | cm                                                |
| radius        | DECIMAL(10,2) | derived from diameter                             |
| nozzle        | VARCHAR(50)   | UNIQUE, e.g. "MS-3"                               |
| fuel          | VARCHAR(50)   | Fuel name; same for every nozzle on a tank        |
| machine_no    | VARCHAR(50)   | Machine catalog value synchronized from active tanks |
| opening_stock | INTEGER       | Baseline stock used by shift-date report calculations |
| active        | BOOLEAN       | Soft archive status; archived rows retain history |

Admins manage tank/nozzle rows through the tank master API and IOCL Inventory.
Archiving a tank changes all its nozzle rows to inactive instead of deleting
them, preserving historical records. Fuel and machine options are synchronized
from active tank rows.

Operational tank records use `shift_date` and `shift_name`; stock reports use
the 06:00–06:00 operating date and treat `opening_stock` as a baseline rather
than a live balance.

## fuel_in

| Column     | Type          | Notes                              |
|------------|---------------|------------------------------------|
| id         | SERIAL PK     |                                    |
| shift_date | DATE          |                                    |
| tank       | VARCHAR(100)  |                                    |
| fuel       | VARCHAR(50)   |                                    |
| qty        | DECIMAL(10,2) |                                    |
| purpose    | VARCHAR(50)   |                                    |
| invoice_no | VARCHAR(100)  |                                    |
| nozzle     | VARCHAR(50)   |                                    |
| timestamp  | TIMESTAMP     | Default NOW()                      |

## nozzle_readings

| Column          | Type          | Notes                              |
|-----------------|---------------|------------------------------------|
| id              | SERIAL PK     |                                    |
| shift_date      | DATE          |                                    |
| tank            | VARCHAR(100)  |                                    |
| fuel            | VARCHAR(50)   |                                    |
| nozzle          | VARCHAR(50)   |                                    |
| current_reading | DECIMAL(12,2) |                                    |
| previous_reading| DECIMAL(12,2) | Default 0                          |
| sale_qty        | DECIMAL(12,2) | current - previous                 |
| timestamp       | TIMESTAMP     | Default NOW()                      |

## dip_records

| Column     | Type          | Notes                                |
|------------|---------------|--------------------------------------|
| id         | SERIAL PK     |                                      |
| shift_date | DATE          |                                      |
| tank       | VARCHAR(100)  |                                      |
| fuel       | VARCHAR(50)   |                                      |
| dip        | DECIMAL(5,2)  | cm                                   |
| liters     | DECIMAL(12,2) | Calculated via trigonometric formula |
| timestamp  | TIMESTAMP     | Default NOW()                        |
