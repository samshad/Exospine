/** What the toast says when ticked Entries were deleted elsewhere before the button was pressed. */
import type { ActionName } from './held-bar';

interface Words {
  /** Rent is gone, Gym is left. */
  readonly one: string;
  /** Rent and Gym are both gone. */
  readonly all: string;
}

const ONE_SKIPPED = '1 entry changed since skipped.';
const ALL_SKIPPED = 'Nothing changed. 2 entries changed since skipped.';

export const GONE: Record<ActionName, Words> = {
  Delete: { one: 'Deleted 1 entry.', all: 'Nothing changed.' },
  Category: { one: `1 changed to Housing. ${ONE_SKIPPED}`, all: ALL_SKIPPED },
  Account: { one: `1 moved to Savings. ${ONE_SKIPPED}`, all: ALL_SKIPPED },
  Book: { one: `1 moved to Acme. ${ONE_SKIPPED}`, all: ALL_SKIPPED },
  Copy: {
    one: 'Copied 1 to Savings. The originals stay in the closed account.',
    all: 'Nothing changed.',
  },
  'Remove from this budget': {
    one: `Removed 1 entry from this budget. ${ONE_SKIPPED}`,
    all: ALL_SKIPPED,
  },
  'Remove from this goal': {
    one: `Removed 1 entry from this goal. ${ONE_SKIPPED}`,
    all: ALL_SKIPPED,
  },
};
