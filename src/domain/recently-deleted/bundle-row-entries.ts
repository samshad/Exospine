import type { Entry } from '../entries/entry';
import type { RemovedRow } from './bundle';
import type { BinShape } from './bundle-budget';
import { entryCategoryIds } from './bundle-transfer';

const unique = (ids: readonly (string | null)[]): string[] => [
  ...new Set(ids.filter((id) => id !== null)),
];

/** The rows a delete of one row with Entries (a Goal, a Loan) removes: the row, then one Entry marker each. */
export function rowWithEntriesRemoved(
  table: 'goals' | 'loans',
  id: string,
  entries: readonly Entry[],
): RemovedRow[] {
  return [
    { table, id, updatedAt: 0 },
    ...entries.map((entry) => ({
      table: 'entries' as const,
      id: entry.id,
      updatedAt: entry.updatedAt,
    })),
  ];
}

/** What the row itself uses, besides its Entries. */
export interface OwnUse {
  readonly accountId: string | null;
  readonly categoryIds: readonly (string | null)[];
  readonly bookId: string | null;
}

/** The Recently Deleted item of one row with Entries: it names what the row and its Entries use. */
export function describeRowWithEntries(
  head: Pick<BinShape, 'amountMinor' | 'currency' | 'itemType' | 'itemId' | 'payload' | 'title'>,
  entries: readonly Entry[],
  own: OwnUse,
): BinShape {
  return {
    ...head,
    entryDate: null,
    accountIds: unique([own.accountId, ...entries.map((entry) => entry.accountId)]),
    categoryIds: unique([...own.categoryIds, ...entries.flatMap(entryCategoryIds)]),
    bookIds: unique([own.bookId, ...entries.map((entry) => entry.bookId)]),
  };
}
