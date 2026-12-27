import { historySession } from './history-session';
import { newId } from './new-id';

const store = historySession<number | null>({
  prefix: 'entry-amount:',
  isValue: (value): value is number | null =>
    typeof value === 'number' && Number.isSafeInteger(value) && value > 0,
  empty: null,
  isEmpty: (value) => value === null,
});

/** Keeps a new Entry's starting amount out of the address: the router state only carries its key. */
export function holdEntryAmount(amountMinor: number | undefined): { amountKey?: string } {
  if (amountMinor === undefined) return {};
  const amountKey = newId();
  store.write(amountKey, amountMinor);
  return { amountKey };
}

function amountKeyOf(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('amountKey' in state)) return null;
  return typeof state.amountKey === 'string' ? state.amountKey : null;
}

export function heldEntryAmount(state: unknown): number | undefined {
  return store.read(amountKeyOf(state)) ?? undefined;
}

/** Drops the amount once it is saved, so a reload does not fill it in a second time. */
export function forgetEntryAmount(state: unknown): void {
  const amountKey = amountKeyOf(state);
  if (amountKey !== null) store.write(amountKey, null);
}
