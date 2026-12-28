/**
 * The matched rows, then the other rows of their Transfers that were not already among them.
 * `readGroups` runs once, and only when a matched row belongs to a Transfer.
 */
export async function withTransferPartners<T extends { readonly id: string }>(
  matched: readonly T[],
  groupOf: (row: T) => string | null,
  readGroups: (groups: readonly string[]) => Promise<readonly T[]>,
): Promise<T[]> {
  const have = new Set(matched.map((row) => row.id));
  const groups = [...new Set(matched.flatMap((row) => groupOf(row) ?? []))];
  const partners = groups.length === 0 ? [] : await readGroups(groups);
  return [...matched, ...partners.filter((row) => !have.has(row.id))];
}
