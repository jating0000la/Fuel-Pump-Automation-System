import type { CurrentShiftContext, ShiftName } from '@pump/shared';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Returns the current date in YYYY-MM-DD format, adjusted to IST (UTC+5:30).
 * If the current UTC time is before 00:30, the IST date is still the previous day.
 * Fuel rates also use a 6 AM IST cutoff — rates before 6 AM IST use the
 * previous day's effective date (handled in the fuel-rate service).
 */
export function toISTDate(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  return ist.toISOString().slice(0, 10);
}

/**
 * Returns the IST date but applies the 6 AM cutoff rule:
 * if the IST time is before 06:00, the effective date is the previous day.
 */
export function effectiveFuelRateDate(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const istHour = ist.getUTCHours();
  const dateStr = ist.toISOString().slice(0, 10);
  if (istHour < 6) {
    // Use previous day
    const prev = new Date(ist.getTime() - 24 * 60 * 60 * 1000);
    return prev.toISOString().slice(0, 10);
  }
  return dateStr;
}

export function getCurrentShiftContext(date: Date = new Date()): CurrentShiftContext {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const istHour = ist.getUTCHours();
  const shiftName: ShiftName = istHour >= 6 && istHour < 18 ? 'Day' : 'Night';

  return {
    shiftDate: effectiveFuelRateDate(date),
    shiftName,
    timezone: 'Asia/Kolkata',
  };
}

export function currentTimestamp(): string {
  return new Date().toISOString();
}
