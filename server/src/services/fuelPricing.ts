import type { PoolClient } from 'pg';
import type { ShiftName } from '@pump/shared';
import { pool } from '../config';
import { historicalFuelRateSql } from '../models/fuelRateSql';

/** Historical forms have a shift, not an exact sale time. Use the end of that
 * shift, capped at now, and never a rate announced after that boundary. */
export function pricingCutoff(date: string, shift: ShiftName, now = new Date()): string {
  const start = new Date(`${date}T06:00:00+05:30`).getTime();
  const end = start + (shift === 'Day' ? 12 : 24) * 60 * 60 * 1000;
  return new Date(Math.min(now.getTime(), end - 1)).toISOString();
}

export async function getEntryFuelRate(fuel: string, date: string, shift: ShiftName, client?: PoolClient): Promise<{ id: number; rate: number } | null> {
  const result = await (client ?? pool).query<{ id: number; rate: number }>(
    `SELECT r.id, ${historicalFuelRateSql('$3::timestamptz')} AS rate FROM fuel_rates r
     WHERE fuel_name=$1 AND date<=$2 AND effective_at<=$3::timestamptz
     ORDER BY date DESC,effective_at DESC,id DESC LIMIT 1`,
    [fuel, date, pricingCutoff(date, shift)],
  );
  return result.rows[0] ?? null;
}
