/** One id a merge replaces (`from`) with the one it keeps (`to`). */
export interface IdRemap<T extends string> {
  readonly from: T;
  readonly to: T;
}

/** Account ids after merges: each source becomes its target, each id kept once, order kept. */
export function remapAccountIds<T extends string>(
  ids: readonly T[],
  remaps: readonly IdRemap<T>[],
): T[] {
  const moved = ids.map((id) => remaps.find((r) => r.from === id)?.to ?? id);
  return moved.filter((id, i) => moved.indexOf(id) === i);
}
