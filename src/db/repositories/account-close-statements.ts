import {
  type Account,
  type AccountClosePlan,
  type AccountId,
  buildDeleteBundle,
  DEFAULT_ACCOUNT_ID,
  type DeleteBundle,
  type DeleteTarget,
  type Entry,
  goalEntriesAfterClose,
  type LoanId,
  nextStamp,
  primaryAfterClose,
  type RecentlyDeletedItem,
  transferDeleteTarget,
  type UtcMillis,
  utcMillis,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { type BookMove, moveRowStatements } from './account-close-books';
import { setDevicePreferenceStatement } from './device-preferences-repository';
import { goalItemEntriesStatement } from './goal-item-entries-statement';
import { gated, rowsStampSql, stampedBinStatement } from './guarded-delete-statements';
import { guardedMarkerStatement } from './marker-statements';
import { restoreItemsStatements } from './recently-deleted-restore';
import { BIN_EXISTS } from './recently-deleted-row';
import { deleteEntryRowStatement, updateBinItemStatement } from './recently-deleted-statements';
import { stillWaiting } from './schedule-statements';
import { placeholders, SET_STAMP } from './sql-fragment';

/** The names a stopped Entry's Recently Deleted title needs (the Category, each half's Account). */
export interface StopNames {
  categoryName(entry: Entry): string | null;
  accountName(id: AccountId | null): string | null;
}

const NO_NAMES: StopNames = { categoryName: () => null, accountName: () => null };

/** What else names the closing Account, read before the close; the Undo puts it back. */
export interface CloseBefore {
  /** The binned Goal items naming the Account, as they were. */
  readonly goalItems: readonly RecentlyDeletedItem[];
  /** The Loans on the Account. */
  readonly loanIds: readonly LoanId[];
  /** The time the close was written at: tells Undo which Goal items still carry the close's stamp. */
  readonly closedAt: UtcMillis;
  /** The moved rows whose Book follows them to the new Account (02 §4.2.4), and no other row. */
  readonly books: readonly BookMove[];
}

export const NOTHING_BEFORE: CloseBefore = {
  goalItems: [],
  loanIds: [],
  closedAt: utcMillis(0),
  books: [],
};

/** One delete target per stopped item: an Entry, or a Transfer with both halves, From first. */
function stopTargets(stops: AccountClosePlan['stops'], names: StopNames): DeleteTarget[] {
  return stops.flatMap((rows): DeleteTarget[] => {
    const [first] = rows;
    if (first === undefined) return [];
    if (first.transferGroup === null)
      return [{ type: 'entry', entry: first, categoryName: names.categoryName(first) }];
    return [
      transferDeleteTarget([first, ...rows.slice(1)], (half) =>
        names.accountName(half?.accountId ?? null),
      ),
    ];
  });
}

/**
 * The stops as one guarded delete per item: its markers and bin item are written, and its rows
 * removed, only while every row of the item is still waiting (a Transfer: both halves). A bill
 * paid since the plan, by auto-pay or a sync, stays where it is and is never binned.
 */
function stopStatements(bundle: DeleteBundle, now: UtcMillis): Statement[] {
  return bundle.items.flatMap((item): Statement[] => {
    const { payload } = item;
    const ids =
      payload.type === 'entry'
        ? [payload.entry.id]
        : payload.type === 'transfer'
          ? payload.halves.map((half) => half.id)
          : [];
    if (ids.length === 0) return [];
    const guard = stillWaiting(ids);
    const markers = ids.map((id) =>
      guardedMarkerStatement(
        { id: `entries:${id}`, tableName: 'entries', rowId: id },
        now,
        `FROM entries WHERE id = ? AND ${guard.sql}`,
        [id, ...guard.params],
      ),
    );
    // Stamped in SQL from the live rows, like `guardedBundleStatements`: the item is never older
    // than its markers, so Undo's restore stamp does not lose to a newer marker.
    const own = new Set<string>(ids);
    const stamp = rowsStampSql(
      bundle.markers.filter((marker) => own.has(marker.rowId)),
      now,
    );
    const bin = stampedBinStatement(item, stamp, guard);
    const removals = ids.map((id) =>
      gated(deleteEntryRowStatement(id), { sql: BIN_EXISTS, params: [item.id] }),
    );
    return [...markers, bin, ...removals];
  });
}

/**
 * A Loan on the closing Account follows its soonest waiting Installment that the plan moved: the
 * Account that Installment went to. No moved Installment leaves the Loan where it is.
 */
function loanMoveStatements(plan: AccountClosePlan, from: AccountId, now: UtcMillis): Statement[] {
  const ids = plan.moves.flatMap((move) => move.ids);
  if (ids.length === 0) return [];
  const soonest = `SELECT e.account_id FROM entries e
      WHERE e.loan_id = loans.id AND e.id IN (${placeholders(ids.length)}) AND e.account_id <> ?
      ORDER BY e.occurred_on, e.id LIMIT 1`;
  const own = [...ids, from];
  return [
    {
      sql: `UPDATE loans SET account_id = (${soonest}), ${SET_STAMP}
        WHERE account_id = ? AND EXISTS (${soonest})`,
      params: [...own, now, from, ...own],
    },
  ];
}

/**
 * Puts each moved Loan back while it still sits on the Account the close moved it to. Only Loans
 * that were on the closing Account (`loanIds`) move: one already on the target stays there.
 */
function loanMoveBackStatements(
  plan: AccountClosePlan,
  loanIds: readonly LoanId[],
  now: UtcMillis,
): Statement[] {
  if (loanIds.length === 0) return [];
  return plan.moves.map((move) => ({
    sql: `UPDATE loans SET account_id = ?, ${SET_STAMP}
      WHERE account_id = ? AND id IN (${placeholders(loanIds.length)})
        AND id IN (SELECT loan_id FROM entries WHERE id IN (${placeholders(move.ids.length)}))`,
    params: [move.from, now, move.to, ...loanIds, ...move.ids],
  }));
}

/**
 * Binned Goal items: each waiting Entry of the payload on the closing Account is dropped, like a
 * stopped one (a Transfer with both halves). The item's Account, Category and Book lists follow.
 */
function goalItemStatements(
  goalItems: readonly RecentlyDeletedItem[],
  accountId: AccountId,
  now: UtcMillis,
): Statement[] {
  return goalItems.flatMap((item): Statement[] => {
    const { payload } = item;
    if (payload.type !== 'goal') return [];
    const entries = goalEntriesAfterClose(payload.entries, accountId);
    if (entries === null) return [];
    return goalItemEntriesStatement(item, entries, now);
  });
}

/**
 * Puts back each binned Goal item the close changed, as it was, only while it still carries the
 * stamp the close gave it: an edit made in the Undo window is kept.
 */
function goalItemsBackStatements(
  before: CloseBefore,
  accountId: AccountId,
  now: UtcMillis,
): Statement[] {
  return before.goalItems.flatMap((item): Statement[] =>
    item.payload.type === 'goal' && goalEntriesAfterClose(item.payload.entries, accountId) !== null
      ? [updateBinItemStatement(item, now, nextStamp(before.closedAt, item.updatedAt))]
      : [],
  );
}

/**
 * Closes the Account in one write with its plan: each move changes the waiting row's Account (only
 * while it is still waiting there), each stop (only while every row of it is still waiting) sends the
 * Entry (a Transfer: both halves) to Recently Deleted under `groupId` (ADR 0031), then the close and, when it was Primary, Primary
 * moves to the Default Account.
 */
export function closeAccountStatements(
  account: Account,
  primaryId: AccountId | null,
  plan: AccountClosePlan,
  now: UtcMillis,
  groupId: string,
  names: StopNames = NO_NAMES,
  before: CloseBefore = NOTHING_BEFORE,
): Statement[] {
  const books = new Map(before.books.map((book) => [book.id, book]));
  const moves = plan.moves.flatMap((move) =>
    move.ids.flatMap((id) => moveRowStatements(id, move, books.get(id), now, true)),
  );
  const stops = stopStatements(
    buildDeleteBundle(stopTargets(plan.stops, names), now, groupId),
    now,
  );
  const close: Statement = {
    sql: `UPDATE accounts SET is_closed = 1, ${SET_STAMP}
      WHERE id = ? AND is_closed = 0 AND is_default = 0`,
    params: [now, account.id],
  };
  const after = primaryAfterClose(account, primaryId);
  const primary =
    after === primaryId || after === null
      ? []
      : [setDevicePreferenceStatement('primaryAccountId', after)];
  return [
    ...moves,
    ...loanMoveStatements(plan, account.id, now),
    ...goalItemStatements(before.goalItems, account.id, now),
    ...stops,
    close,
    ...primary,
  ];
}

/**
 * Reverses the close once: reopens the Account (stamped newer), moves each moved row back while it
 * still sits where the close put it, and restores the stopped items from `items` (the group's
 * bin items), and puts back what `before` read: the Goal items as they were, the moved Loans.
 * Primary goes back only when this Account was Primary at close time and Primary still sits where
 * the close moved it, so a Primary picked during the Undo window is kept.
 */
export function undoCloseStatements(
  accountId: AccountId,
  previousPrimary: AccountId | null,
  plan: AccountClosePlan,
  items: readonly RecentlyDeletedItem[],
  now: UtcMillis,
  before: CloseBefore = NOTHING_BEFORE,
): Statement[] {
  const reopen: Statement = {
    sql: `UPDATE accounts SET is_closed = 0, ${SET_STAMP} WHERE id = ?`,
    params: [now, accountId],
  };
  const books = new Map(before.books.map(({ id, from, to }) => [id, { id, from: to, to: from }]));
  const back = plan.moves.flatMap((move) =>
    move.ids.flatMap((id) =>
      moveRowStatements(id, { from: move.to, to: move.from }, books.get(id), now, false),
    ),
  );
  const primary: Statement[] =
    previousPrimary === accountId
      ? [
          {
            sql: `UPDATE device_preferences SET value = ?
              WHERE key = 'primaryAccountId' AND value = ?`,
            params: [accountId, DEFAULT_ACCOUNT_ID],
          },
        ]
      : [];
  const goals = goalItemsBackStatements(before, accountId, now);
  return [
    reopen,
    ...back,
    ...loanMoveBackStatements(plan, before.loanIds, now),
    ...goals,
    ...restoreItemsStatements(items, now),
    ...primary,
  ];
}
