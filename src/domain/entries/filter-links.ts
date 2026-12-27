/**
 * The Goals or Loans the Entries filter knows, open ones first, then archived ones (each list in
 * Plan order). Archived ones are only needed while the filter holds ids of that kind: the panel
 * shows an archived one only while it is picked, as for Budgets. Undefined until every list
 * needed has loaded, so `cleanFilter` never drops an archived id that is still loading.
 */
export function filterLinkList<T>(
  open: readonly T[] | undefined,
  archived: readonly T[] | undefined,
  needArchived: boolean,
): readonly T[] | undefined {
  if (open === undefined) return undefined;
  if (!needArchived) return open;
  return archived === undefined ? undefined : [...open, ...archived];
}
