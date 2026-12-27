/** A part under this share of the total goes to "Other" (chart only). */
export const OTHER_MIN_PERCENT = 3;
/** At most this many parts are named; the rest go to "Other". */
export const OTHER_MAX_PARTS = 8;

/**
 * The share chart's parts from rows already ranked, largest first: a row stays named while fewer
 * than 8 are named and it holds at least 3% of the total; the rest add up to `other` (null when none).
 */
export function shareParts<T extends { readonly key: string; readonly amount: bigint }>(
  rows: readonly T[],
): { named: T[]; other: bigint | null } {
  const total = rows.reduce((sum, row) => sum + row.amount, 0n);
  const named: T[] = [];
  let other: bigint | null = null;
  for (const row of rows) {
    if (named.length < OTHER_MAX_PARTS && row.amount * 100n >= total * BigInt(OTHER_MIN_PERCENT)) {
      named.push(row);
    } else {
      other = (other ?? 0n) + row.amount;
    }
  }
  return { named, other };
}
