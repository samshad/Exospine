import type { Entry } from '../entries/entry';
import type { DeleteTarget } from './bundle';
import { OTHER_ACCOUNT_NAME } from './item';

/** The Category ids an Entry names, for the delete guards. */
export const entryCategoryIds = (entry: Entry): string[] =>
  [entry.categoryId, entry.subcategoryId].filter((id) => id !== null);

/**
 * The delete target for one Transfer from whichever halves are at hand: both halves From first
 * when the pair is complete, else the first two as given (or the one left). `nameOf` gives a
 * half's Account name; a missing name reads "Other account".
 */
export function transferDeleteTarget(
  halves: readonly [Entry, ...Entry[]],
  nameOf: (half: Entry | undefined) => string | null,
): Extract<DeleteTarget, { type: 'transfer' }> {
  const [first, second] = halves;
  const out = halves.find((half) => half.direction === 'outflow');
  const into = halves.find((half) => half.direction === 'inflow');
  return {
    type: 'transfer',
    halves:
      out !== undefined && into !== undefined
        ? [out, into]
        : second === undefined
          ? [first]
          : [first, second],
    fromName: nameOf(out) ?? OTHER_ACCOUNT_NAME,
    toName: nameOf(into) ?? OTHER_ACCOUNT_NAME,
  };
}
