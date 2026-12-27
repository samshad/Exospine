import { toastIfNotKept } from './retrying-save';

/** Swaps the item with its neighbour; the ends stay put. */
function shift<I>(ids: readonly I[], id: I, by: -1 | 1): readonly I[] {
  const from = ids.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  return moveTo(ids, id, to);
}

export function moveUp<I>(ids: readonly I[], id: I): readonly I[] {
  return shift(ids, id, -1);
}

export function moveDown<I>(ids: readonly I[], id: I): readonly I[] {
  return shift(ids, id, 1);
}

/** Puts the item at `index` (0-based) and slides the others over. */
export function moveTo<I>(ids: readonly I[], id: I, index: number): readonly I[] {
  const from = ids.indexOf(id);
  if (from < 0 || index < 0 || index >= ids.length || from === index) return ids;
  const next = ids.filter((other) => other !== id);
  next.splice(index, 0, id);
  return next;
}

/**
 * The order to show: the user's held order (dropping items that are gone),
 * with any item it doesn't know yet at the end; the saved order when none is held.
 */
export function orderedItems<T extends { readonly id: string }>(
  items: readonly T[],
  held: readonly T['id'][] | null,
): readonly T[] {
  if (held === null) return items;
  const byId = new Map(items.map((item) => [item.id, item]));
  const known = held.flatMap((id) => byId.get(id) ?? []);
  const seen = new Set(held);
  return [...known, ...items.filter((item) => !seen.has(item.id))];
}

/** The order of `open` after `id` is dropped onto the place of `target` (the held order, else the saved one). */
export function movedOrder<T extends { readonly id: string }>(
  open: readonly T[],
  held: readonly T['id'][] | null,
  id: T['id'],
  target: T['id'],
): readonly T['id'][] {
  const ids = orderedItems(open, held).map((item) => item.id);
  return moveTo(ids, id, ids.indexOf(target));
}

export function sameOrder(a: readonly { id: string }[], b: readonly { id: string }[]): boolean {
  return a.length === b.length && a.every((item, i) => item.id === b[i]?.id);
}

/** What the reorder Done step needs from its screen. */
export interface ReorderDone {
  /** The order save is in flight: Done does nothing then. */
  readonly saving: boolean;
  /** The shown order differs from the saved one. */
  readonly dirty: boolean;
  /** Starts the order save and calls back once it settles. */
  readonly save: (settled: { onSuccess: () => void; onError: (error: unknown) => void }) => void;
  /** Leaves the reorder: at once when nothing changed, else once the save succeeds. */
  readonly leave: () => void;
  /** The screen's own failure text (#219). */
  readonly failedText: string;
}

/** Done on a reorder: nothing while saving, leave when unchanged, else save then leave. */
export function finishReorder(step: ReorderDone): void {
  if (step.saving) return;
  if (!step.dirty) {
    step.leave();
    return;
  }
  step.save({
    onSuccess: step.leave,
    onError: (error: unknown) => {
      toastIfNotKept(error, step.failedText);
    },
  });
}
