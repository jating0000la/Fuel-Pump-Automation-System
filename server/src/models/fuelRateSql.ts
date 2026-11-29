/** SQL fragments only: callers supply a static SQL cutoff/alias, never request text.
 * A later audited correction must not leak into a historical-time quote. */
export function historicalFuelRateSql(cutoffSql: string, alias = 'r'): string {
  return `COALESCE((
    SELECT (history.original_value->>'rate')::numeric FROM correction_history history
    WHERE history.entity_type='fuel_rates' AND history.entity_id=${alias}.id::text
      AND history.created_at>${cutoffSql} AND history.original_value->>'rate' IS NOT NULL
    ORDER BY history.created_at,history.id LIMIT 1
  ),${alias}.rate)`;
}
