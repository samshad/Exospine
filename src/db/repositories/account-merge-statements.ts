import {
  type Account,
  type AccountId,
  checkMerge,
  type Entry,
  err,
  goalEntriesAfterMerge,
  type ItemPayload,
  nextStamp,
  ok,
  primaryAfterMerge,
  remapAccountIds,
  remapReportState,
  type RecentlyDeletedItem,
  type Result,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { listBudgets, updateBudgetStatement } from './budgets-repository';
import { setDevicePreferenceStatement } from './device-preferences-repository';
import { TRANSFER_GROUPS_BETWEEN } from './account-stats-repository';
import { dropCountedWatchesStatement } from './counted-balance-repository';
import { goalItemEntriesStatement } from './goal-item-entries-statement';
import { listAccounts } from './accounts-repository';
import { insertMarkerWhenStatement } from './marker-statements';
import { mergeOnce, tablesUnchanged } from './merge-guard';
import { listAllBinItems } from './recently-deleted-repository';
import {
  binItemMarker,
  deleteBinItemStatement,
  updateBinItemStatement,
} from './recently-deleted-statements';
import { customReportUnchanged, savedReportRemapStatements } from './saved-report-remap';
import { joinFragments, NEXT_STAMP, SET_STAMP } from './sql-fragment';
import { MARKER_COLUMNS } from './table-columns';

/** `closedName`: the Closed Account, the target when both are; null: an Account is not there. */
export interface AccountMergeRefusal {
  readonly closedName: string | null;
}

function moveAllEntriesStatement(
  sourceId: AccountId,
  targetId: AccountId,
  now: UtcMillis,
): Statement {
  return {
    sql: `UPDATE entries SET account_id = ?, ${SET_STAMP} WHERE account_id = ?`,
    params: [targetId, now, sourceId],
  };
}

/** Every Loan on `sourceId` now names `targetId`; Goals name no Account and are not touched. */
function moveLoansStatement(sourceId: AccountId, targetId: AccountId, now: UtcMillis): Statement {
  return {
    sql: `UPDATE loans SET account_id = ?, ${SET_STAMP} WHERE account_id = ?`,
    params: [targetId, now, sourceId],
  };
}

/** The last statement of the merge; its Delete Marker is the first (`mergeOnce`). */
const removeSourceStatement = (sourceId: AccountId): Statement => ({
  sql: 'DELETE FROM accounts WHERE id = ?',
  params: [sourceId],
});

/** Both halves of every Transfer between the two Accounts, as they are when the batch runs. */
const SPANNING_TRANSFER = `kind = 'transfer' AND account_id IN (?, ?) AND transfer_group IN (${TRANSFER_GROUPS_BETWEEN})`;

function deleteSpanningTransferStatements(
  source: Account,
  target: Account,
  now: UtcMillis,
): Statement[] {
  const pairParams = [source.id, target.id, source.id, target.id];
  return [
    {
      sql: `INSERT OR REPLACE INTO delete_markers (${MARKER_COLUMNS.join(', ')})
        SELECT 'merge:' || ? || ':entries:' || id, 'entries', id, ${NEXT_STAMP}, ${NEXT_STAMP}, ${NEXT_STAMP}
        FROM entries WHERE ${SPANNING_TRANSFER}`,
      params: [source.id, now, now, now, ...pairParams],
    },
    { sql: `DELETE FROM entries WHERE ${SPANNING_TRANSFER}`, params: pairParams },
  ];
}

function repointTransferTitle(
  title: string,
  halves: readonly Entry[],
  sourceId: AccountId,
  targetName: string,
): string {
  const parts = title.split(' → ');
  const [left, right] = parts;
  if (parts.length !== 2 || left === undefined || right === undefined) return title;
  const outOnSource = halves.some((h) => h.direction === 'outflow' && h.accountId === sourceId);
  const inOnSource = halves.some((h) => h.direction === 'inflow' && h.accountId === sourceId);
  const fromName = outOnSource ? targetName : left;
  const toName = inOnSource ? targetName : right;
  return `${fromName} → ${toName}`;
}

/**
 * Repoints one binned item that names `sourceId` to `target`, so Recently Deleted restores it
 * whole (plan section 9 decision 5).
 */
function repointBinItemStatement(
  item: RecentlyDeletedItem,
  sourceId: AccountId,
  target: Account,
  now: UtcMillis,
): Statement[] {
  const { payload } = item;
  let nextPayload: ItemPayload;
  let nextTitle = item.title;
  const repointEntry = (e: Entry): Entry =>
    e.accountId === sourceId ? { ...e, accountId: target.id } : e;

  if (payload.type === 'entry') {
    nextPayload = { type: 'entry', entry: { ...payload.entry, accountId: target.id } };
  } else if (payload.type === 'transfer') {
    nextTitle = repointTransferTitle(item.title, payload.halves, sourceId, target.name);
    const [first, second] = payload.halves;
    nextPayload = {
      type: 'transfer',
      halves:
        second === undefined ? [repointEntry(first)] : [repointEntry(first), repointEntry(second)],
    };
  } else if (payload.type === 'budget') {
    const accountIds = remapAccountIds(payload.budget.accountIds, [
      { from: sourceId, to: target.id },
    ]);
    nextPayload = { ...payload, budget: { ...payload.budget, accountIds } };
  } else if (payload.type === 'saved-report') {
    const state = remapReportState(payload.report.state, {
      accounts: [{ from: sourceId, to: target.id }],
    });
    if (state === payload.report.state) return [];
    nextPayload = { ...payload, report: { ...payload.report, state } };
  } else if (payload.type === 'goal') {
    const kept = goalEntriesAfterMerge(payload.entries, sourceId, target.id);
    return goalItemEntriesStatement(item, kept, now);
  } else if (payload.type === 'loan') {
    const { loan } = payload;
    nextPayload = {
      ...payload,
      loan: loan.accountId === sourceId ? { ...loan, accountId: target.id } : loan,
      entries: payload.entries.map(repointEntry),
    };
  } else {
    return [];
  }

  const nextAccountIds = remapAccountIds(item.accountIds, [{ from: sourceId, to: target.id }]);
  return [
    updateBinItemStatement(
      { ...item, payload: nextPayload, title: nextTitle, accountIds: nextAccountIds },
      now,
    ),
  ];
}

function binMergeStatements(
  binItems: readonly RecentlyDeletedItem[],
  source: Account,
  target: Account,
  now: UtcMillis,
): Statement[] {
  return binItems
    .filter((item) => item.accountIds.includes(source.id) || item.payload.type === 'saved-report')
    .flatMap((item) =>
      item.payload.type === 'transfer' && item.accountIds.includes(target.id)
        ? [
            deleteBinItemStatement(item.id),
            insertMarkerWhenStatement(binItemMarker(item, nextStamp(now, item.updatedAt)), {
              sql: '1',
              params: [],
            }),
          ]
        : repointBinItemStatement(item, source.id, target, now),
    );
}

/** Every live Budget that names `source` now names `target`, once (story 86). */
async function budgetStatements(
  client: ReadClient,
  source: Account,
  target: Account,
  now: UtcMillis,
): Promise<Statement[]> {
  const remaps = [{ from: source.id, to: target.id }];
  return (await listBudgets(client))
    .filter((budget) => budget.accountIds.includes(source.id))
    .map((budget) =>
      updateBudgetStatement(
        { ...budget, accountIds: remapAccountIds(budget.accountIds, remaps) },
        now,
      ),
    );
}

/** Merging the Primary Account moves Primary with it, decided on what is stored when the batch runs. */
const movePrimaryStatement = (source: Account, target: Account): Statement =>
  setDevicePreferenceStatement(
    'primaryAccountId',
    primaryAfterMerge(source, target, source.id) ?? target.id,
    {
      sql: `EXISTS (SELECT 1 FROM device_preferences WHERE key = 'primaryAccountId' AND value = ?)`,
      params: [source.id],
    },
  );

/**
 * Atomic Account Merge batch (02 §4.3.9, ADR 0012): moves every Entry on the source at write time
 * to the target, so none is left, deletes both halves of the Transfers between the two (picked at
 * write time) with Delete Markers, retires matching Recently Deleted Transfers, repoints remaining
 * Recently Deleted items (Budgets included), rewrites the Account lists of live Budgets, removes the
 * source permanently with a Delete Marker, and hands Primary to the target when the source was
 * Primary. All or nothing (`mergeOnce`): nothing happens when the source became the Default Account
 * or a table or the remembered Custom Report changed meanwhile. Fresh rows that do not allow the
 * merge: a refusal that names why, or an empty batch for a reason that has none.
 */
export async function mergeAccountStatements(
  client: ReadClient,
  from: Account,
  into: Account,
  now: UtcMillis,
): Promise<Result<Statement[], AccountMergeRefusal>> {
  const unchanged = await tablesUnchanged(client, [
    'accounts',
    'budgets',
    'saved_reports',
    'recently_deleted',
  ]);
  const sameView = await customReportUnchanged(client);
  const accounts = await listAccounts(client);
  const source = accounts.find((account) => account.id === from.id);
  const target = accounts.find((account) => account.id === into.id);
  if (source === undefined || target === undefined) return err({ closedName: null });
  const allowed = checkMerge(source, target);
  if (!allowed.ok) {
    if (allowed.error !== 'account-closed') return ok([]);
    return err({ closedName: (target.isClosed ? target : source).name });
  }

  const binItems = await listAllBinItems(client);

  const statements: Statement[] = [
    ...deleteSpanningTransferStatements(source, target, now),
    moveAllEntriesStatement(source.id, target.id, now),
    moveLoansStatement(source.id, target.id, now),
    ...(await budgetStatements(client, source, target, now)),
    ...(await savedReportRemapStatements(
      client,
      { accounts: [{ from: source.id, to: target.id }] },
      now,
    )),
    ...binMergeStatements(binItems, source, target, now),
    dropCountedWatchesStatement(source.id, target.id),
    movePrimaryStatement(source, target),
    removeSourceStatement(source.id),
  ];
  const notDefault = { sql: 'is_default = 0', params: [] };
  const guard = joinFragments([unchanged, sameView, notDefault], ' AND ');
  return ok(mergeOnce('accounts', source.id, guard, statements, now));
}
