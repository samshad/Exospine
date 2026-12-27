/**
 * Whole-number shares of the positive `amounts`, largest remainder: every share is floored, then
 * the leftover points go to the biggest remainders (earlier rows first on a tie), so the shares
 * sum to exactly 100. Amounts at or below zero, or a sum of zero, give all zeros.
 */
export function sharePercents(amounts: readonly bigint[]): number[] {
  const total = amounts.reduce((s, a) => s + a, 0n);
  if (total <= 0n || amounts.some((a) => a < 0n)) return amounts.map(() => 0);
  const shares = amounts.map((amount, index) => ({
    index,
    floor: (amount * 100n) / total,
    rest: (amount * 100n) % total,
  }));
  let left = 100n - shares.reduce((s, x) => s + x.floor, 0n);
  const byRest = [...shares].sort((a, b) =>
    a.rest === b.rest ? a.index - b.index : a.rest > b.rest ? -1 : 1,
  );
  for (const share of byRest) {
    if (left <= 0n) break;
    share.floor += 1n;
    left -= 1n;
  }
  return shares.map((share) => Number(share.floor));
}
