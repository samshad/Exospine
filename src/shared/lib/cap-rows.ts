/** The first `limit` rows to show and how many are left over. */
export function capRows<T>(rows: readonly T[], limit: number): { shown: T[]; more: number } {
  return { shown: rows.slice(0, limit), more: Math.max(0, rows.length - limit) };
}
