import {
  buildDeleteBundle,
  type BulkSkip,
  type DeleteTarget,
  type Entry,
  planBulk,
  transferDeleteTarget,
  transferUnits,
} from '@/domain';
import { newId } from '@/shared/lib/new-id';

import { listAccounts } from '../repositories/accounts-repository';
import { listCategories } from '../repositories/categories-repository';
import { planTrimStatements } from '../repositories/loan-plan-trim';
import { listFinancedStartIds } from '../repositories/loans-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { getSelectionRows, type SelectionRow } from '../repositories/selection-rows';
import { saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import { selectionKeys } from './bulk-support';
import { useTrimRecords } from './plan-trim-records';
import { type DeleteInTurn, earlierTrimEnded, useTrimTurn } from './plan-trim-turns';
import { useReadThenWrite } from './read-then-write';

export interface BulkDeleteInput {
  /** The rows the dialog showed; the write re-reads them by their keys. */
  readonly rows: readonly SelectionRow[];
}

export interface BulkDeleteResult {
  /** The Undo group; null when nothing was eligible and nothing was written. */
  readonly groupId: string | null;
  readonly done: { readonly entries: number; readonly transfers: number };
  readonly skipped: readonly BulkSkip[];
}

/** One delete target per standalone Entry and per Transfer (both halves as one item). */
function toTargets(eligible: readonly Entry[], rows: readonly SelectionRow[]): DeleteTarget[] {
  const named = new Map(rows.map((row) => [row.entry.id, row]));
  const nameOf = (half: Entry | undefined) =>
    half === undefined ? null : (named.get(half.id)?.accountName ?? null);
  return transferUnits(eligible).map((unit): DeleteTarget => {
    const [first] = unit;
    return first.kind === 'transfer' && first.transferGroup !== null
      ? transferDeleteTarget(unit, nameOf)
      : { type: 'entry', entry: first, categoryName: named.get(first.id)?.categoryName ?? null };
  });
}

/**
 * Deletes a selection as one "Deleted together" group (plan C §4, ADR 0019, ADR 0020). Re-reads
 * the rows, skips Closed Account rows and counts them, and writes one bundle in one batch.
 * A Covered Entry among them asks one question for the whole selection (ADR 0046).
 * Delete needs no "changed since" skip: a delete wins over a newer edit (plan B §9).
 */
export function useBulkDelete(): DeleteInTurn<BulkDeleteResult, BulkDeleteInput> {
  const records = useTrimRecords();
  const remove = useReadThenWrite<BulkDeleteInput, BulkDeleteResult>(async (client, input, now) => {
    await earlierTrimEnded(input);
    const keys = selectionKeys(input.rows);
    const [fresh, accounts, categories] = await Promise.all([
      getSelectionRows(client, keys),
      listAccounts(client),
      listCategories(client),
    ]);
    const plan = planBulk(
      'delete',
      fresh.map((row) => row.entry),
      { accounts, categories, pickedKind: null },
    );
    const targets = toTargets(plan.eligible, fresh);
    const actionId = newId();
    const transfers = targets.filter((t) => t.type === 'transfer').length;
    const done = { entries: targets.length - transfers, transfers };
    if (targets.length === 0) {
      return {
        key: saveKeys.bulk(actionId),
        statements: [],
        result: { groupId: null, done, skipped: plan.skipped },
      };
    }
    const bundle = buildDeleteBundle(targets, now, actionId);
    const { statements, trims } = await planTrimStatements(client, plan.eligible, actionId, now);
    if (trims.length > 0) records.set(actionId, trims);
    return {
      key: saveKeys.bulk(actionId),
      statements: [...deleteBundleStatements(bundle), ...statements],
      result: { groupId: actionId, done, skipped: plan.skipped },
      filed: {
        verb: 'delete',
        before: plan.eligible,
        after: [],
        total: targets.length,
        financed: { before: await listFinancedStartIds(client), after: new Set() },
      },
    };
  }, BIN_REFRESH);
  return useTrimTurn(remove, ({ rows }) => rows.map(({ entry }) => entry));
}
