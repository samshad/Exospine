import {
  binnedLoanOf,
  type Entry,
  loanRowsRefused,
  type LoanUndoReason,
  type RecentlyDeletedItem,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import { loanRestoreFacts } from './recently-deleted-loan-facts';
import { listAllBinItems } from './recently-deleted-repository';

/** An Undo refused because of a Loan row: nothing was written, all its items stay in Recently Deleted. */
export class LoanRowUndoError extends StorageError {
  readonly refusal: LoanUndoReason;
  /** How many items the Undo was to bring back. */
  readonly items: number;

  constructor(refusal: LoanUndoReason, items: number) {
    super(new Error('A loan row cannot be put back now.'));
    this.refusal = refusal;
    this.items = items;
  }
}

/** The deleted Entries among `items` that belong to a Loan. */
export const loanRowsOf = (items: readonly RecentlyDeletedItem[]): Entry[] =>
  items.flatMap(({ payload }) =>
    payload.type === 'entry' && payload.entry.loanId !== null ? [payload.entry] : [],
  );

/** Why Loan rows of `items` cannot come back, by Entry id, read from fresh amounts. */
export async function loanRowsHeldBack(
  client: ReadClient,
  items: readonly RecentlyDeletedItem[],
): Promise<ReadonlyMap<string, LoanUndoReason>> {
  const rows = loanRowsOf(items);
  if (rows.length === 0) return new Map();
  const [bin, loans] = await Promise.all([
    listAllBinItems(client),
    loanRestoreFacts(client, items),
  ]);
  const deletedAt = new Map<string, number>(items.map((item) => [item.itemId, item.deletedAt]));
  const refused = loanRowsRefused(rows, loans, 'undo', deletedAt);
  return new Map(
    rows.flatMap((row): [string, LoanUndoReason][] => {
      if (binnedLoanOf(bin, row) !== undefined) return [[row.id, 'loan-in-recently-deleted']];
      const reason = refused.get(row.id);
      return reason === undefined ? [] : [[row.id, reason]];
    }),
  );
}

/**
 * The Loans of `items` that changed after these were deleted: the Loan or one of its Entries was
 * saved since, one of its Entries went to Recently Deleted since, or the Loan is not live. Known
 * limit: not when the device clock was set back in between.
 */
export async function loansChangedSince(
  client: ReadClient,
  items: readonly RecentlyDeletedItem[],
): Promise<ReadonlySet<string>> {
  const loanIds = [...new Set(loanRowsOf(items).flatMap(({ loanId }) => loanId ?? []))];
  if (loanIds.length === 0) return new Set();
  const since = items.reduce((first, item) => Math.min(first, item.deletedAt), Infinity);
  const [bin, saved] = await Promise.all([
    listAllBinItems(client),
    client.query<{ id: string }>(
      `SELECT k.value AS id FROM json_each(?) k LEFT JOIN loans l ON l.id = k.value
        WHERE l.id IS NULL OR l.updated_at > ?
          OR EXISTS (SELECT 1 FROM entries e WHERE e.loan_id = l.id AND e.updated_at > ?)`,
      [JSON.stringify(loanIds), since, since],
    ),
  ]);
  const deleted = loanRowsOf(bin.filter((item) => item.deletedAt > since));
  return new Set([...saved.map(({ id }) => id), ...deleted.flatMap(({ loanId }) => loanId ?? [])]);
}

/**
 * Throws when the Loan rows of `items` cannot all come back. Of several reasons it gives the one
 * the person must act on first: the Loan is in Recently Deleted, then its currency or side
 * changed, then the first other one.
 */
export async function assertLoanRowsFit(
  client: ReadClient,
  items: readonly RecentlyDeletedItem[],
): Promise<void> {
  const reasons = [...(await loanRowsHeldBack(client, items)).values()];
  const said =
    reasons.find((reason) => reason === 'loan-in-recently-deleted') ??
    reasons.find((reason) => typeof reason === 'object') ??
    reasons[0];
  if (said !== undefined) throw new LoanRowUndoError(said, items.length);
}
