import { type RecentlyDeletedItem, restoreStamp, type UtcMillis } from '@/domain';
import type { LostLinks } from '@/domain/recently-deleted/lost-link-text';

import type { ReadClient, Statement } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import { lostLinks } from './lost-links';
import { getGroupItems } from './recently-deleted-repository';
import { restoreItemsStatements, undoableItems } from './recently-deleted-restore';
import {
  LoanRowUndoError,
  loanRowsHeldBack,
  loanRowsOf,
  loansChangedSince,
} from './recently-deleted-undo-loans';
import {
  accountsOf,
  accountsThere,
  allInBin,
  entriesOf,
  guardedBackStatements,
  isLedgerItem,
  readLoansOf,
} from './restore-guards';
import { guardedRowRestoreStatements, readCompared, RefusedUndoError } from './restore-guards-rows';
import { withinPlans } from './restore-plan-trim';
import { type SqlFragment, wherePart } from './sql-fragment';

/** What an Undo takes back beside the rows, in the same write: all of it or nothing. */
export interface UndoGroupExtra {
  /** Must hold too when the write starts, else nothing is written. */
  readonly guard: SqlFragment;
  /** Run once the rows are back; each must end in a WHERE clause (see `gated`). */
  readonly statements: readonly Statement[];
}

/** An Undo refused because an Account of its Entries is gone: nothing was written. */
export class AccountGoneUndoError extends StorageError {
  constructor() {
    super(new Error('The account is gone.'));
  }
}

/** A rule that refuses an Undo: nothing was written. */
export type UndoRefusal = LoanRowUndoError | AccountGoneUndoError | RefusedUndoError;

export const isUndoRefusal = (value: unknown): value is UndoRefusal =>
  value instanceof LoanRowUndoError ||
  value instanceof AccountGoneUndoError ||
  value instanceof RefusedUndoError;

/** The Undo of one delete action. */
export interface UndoGroupPlan {
  readonly statements: Statement[];
  /** What comes back by a write that can be held back, so look after it. */
  readonly guarded: readonly RecentlyDeletedItem[];
  /** When it was planned: its stamps tell that it was written (`countCameBack`). */
  readonly now: UtcMillis;
  /** The links the rows come back without. */
  readonly lost?: LostLinks;
}

async function planItems(
  client: ReadClient,
  items: readonly RecentlyDeletedItem[],
  now: UtcMillis,
  extra?: UndoGroupExtra,
): Promise<UndoGroupPlan> {
  const loans = await readLoansOf(client, items);
  // A delete of anything but Entries and Transfers holds one item. Read before the check.
  const [first] = items;
  const compared =
    first !== undefined && !isLedgerItem(first) ? await readCompared(client, first) : null;
  const undoable = await undoableItems(client, items);
  if (extra === undefined && !undoable.some(isLedgerItem)) {
    const [only] = undoable;
    if (only === undefined || compared === null) {
      return { statements: restoreItemsStatements(undoable, now), guarded: [], now };
    }
    return { statements: guardedRowRestoreStatements(only, now, compared), guarded: [only], now };
  }
  const there = accountsThere(accountsOf(undoable));
  const [found] = await client.query<{ ok: number }>(`SELECT ${there.sql} AS ok`, there.params);
  if (found?.ok !== 1) throw new AccountGoneUndoError();
  // A Loan that did not change gets its rows back as they were, and `extra` its trimmed plan.
  const only = await loansChangedSince(client, items);
  const { items: back, stays, trims } = await withinPlans(client, undoable, now, { only });
  if (stays.length > 0) throw new LoanRowUndoError('above-limit', items.length);
  const fits = wherePart(...loans.values(), there, allInBin(back), extra?.guard ?? null);
  const lost = await lostLinks(client, back);
  return {
    statements: guardedBackStatements(back, now, fits, [...(extra?.statements ?? []), ...trims]),
    guarded: back,
    now,
    ...(lost && { lost }),
  };
}

/**
 * Plans the Undo of what one delete action still has in the bin; throws when none is left or it
 * cannot come back. The plan of a Loan that changed since asks for no more than is left. With
 * `extra` its write can be held back, as with Loan rows.
 */
export async function planUndoGroup(
  client: ReadClient,
  groupId: string,
  now: UtcMillis,
  extra?: UndoGroupExtra,
): Promise<UndoGroupPlan> {
  return planItems(client, await getGroupItems(client, groupId), now, extra);
}

/**
 * The next plan of an Undo that was held back: null when nothing is left in the bin. A rule that
 * refuses it (`UndoRefusal`) is an answer, not a failed read, so it is returned.
 * `extra` must be worked out again too.
 */
export async function planUndoGroupAgain(
  client: ReadClient,
  groupId: string,
  now: UtcMillis,
  extra?: UndoGroupExtra,
): Promise<UndoGroupPlan | UndoRefusal | null> {
  const items = await getGroupItems(client, groupId);
  if (items.length === 0) return null;
  try {
    return await planItems(client, items, now, extra);
  } catch (error) {
    if (isUndoRefusal(error)) return error;
    throw error;
  }
}

/**
 * The Loan rows among `items` as they come back when an Account opens again. A Loan that changed
 * since keeps the rows that no longer fit in Recently Deleted, and its plan asks for no more than is
 * left (`withinPlans`); one that did not change gets all of them back as they were. Each Loan has
 * its own guard, so one that changes before the write lands holds back only its own rows. These
 * statements stand before any other that writes to the same Loans.
 */
export async function loanRowsBackStatements(
  client: ReadClient,
  items: readonly RecentlyDeletedItem[],
  now: UtcMillis,
): Promise<Statement[]> {
  // Read first: a change saved after this holds the write back.
  const loans = await readLoansOf(client, items);
  const [reasons, changed] = await Promise.all([
    loanRowsHeldBack(client, items),
    loansChangedSince(client, items),
  ]);
  const perLoan = await Promise.all(
    [...loans].map(async ([loanId, unchanged]) => {
      const rows = items.filter((item) => loanRowsOf([item]).some((row) => row.loanId === loanId));
      const { items: back, trims } = changed.has(loanId)
        ? await withinPlans(
            client,
            rows.filter((item) => !reasons.has(item.itemId)),
            now,
          )
        : { items: rows, trims: [] };
      return guardedBackStatements(back, now, wherePart(unchanged, allInBin(back)), trims);
    }),
  );
  return perLoan.flat();
}

/** After the write of an Undo: nothing of the delete action is left in the bin, whoever took it out. */
export async function groupLeftBin(client: ReadClient, groupId: string): Promise<boolean> {
  return (await getGroupItems(client, groupId)).length === 0;
}

/** The table of the row of each other type of item; its id is the item's `itemId`. */
export const ROW_TABLES = {
  account: 'accounts',
  category: 'categories',
  book: 'books',
  budget: 'budgets',
  goal: 'goals',
  loan: 'loans',
  'tax-rate': 'tax_rates',
  'saved-report': 'saved_reports',
  'tax-filing': 'tax_filings',
} as const;

/** Only for the types asked about: a table that cannot be read must not stop another check. */
const rowThere = (items: readonly RecentlyDeletedItem[]): string =>
  Object.entries(ROW_TABLES)
    .filter(([type]) => items.some(({ itemType }) => itemType === type))
    .map(
      ([type, table]) => `OR (json_extract(i.value, '$.type') = '${type}'
        AND EXISTS (SELECT 1 FROM ${table} WHERE id = json_extract(i.value, '$.itemId')))`,
    )
    .join(' ');

/**
 * How many of `items`, which all left the bin, came back. One did when the marker of the plan
 * made at `now` stands with that plan's stamp, so it was written, whatever happened since. Else
 * when its row is live or it was deleted again: it came back another way, or a drop read before
 * the write was stored after it and replaced the marker. A drop writes the same marker, and with
 * a stamp just past the delete (the device clock was put back) it can be the same stamp, so that
 * one says nothing.
 */
export async function countCameBack(
  client: ReadClient,
  items: readonly RecentlyDeletedItem[],
  now: UtcMillis,
): Promise<number> {
  const asked = items.map((item) => {
    const stamp = restoreStamp(item.deletedAt, now);
    return {
      id: item.id,
      itemId: item.itemId,
      type: item.itemType,
      stamp: stamp === item.deletedAt + 1 ? null : stamp,
      entries: entriesOf(item).map(({ id }) => id),
    };
  });
  const [found] = await client.query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM json_each(?) i WHERE
      EXISTS (SELECT 1 FROM delete_markers
        WHERE id = 'recently_deleted:' || json_extract(i.value, '$.id')
          AND deleted_at = json_extract(i.value, '$.stamp'))
      OR json_extract(i.value, '$.itemId') IN (SELECT item_id FROM recently_deleted)
      OR EXISTS (SELECT 1 FROM json_each(i.value, '$.entries') k
        CROSS JOIN entries e ON e.id = k.value)
      ${rowThere(items)}`,
    [JSON.stringify(asked)],
  );
  return found?.n ?? 0;
}
