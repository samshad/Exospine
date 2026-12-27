import { type TaxRateRecord, type TaxRateUsage } from '@/domain';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { heldBack } from '../repositories/guarded-delete-statements';
import {
  planTaxRateDelete,
  undoDeleteTaxRateStatements,
} from '../repositories/tax-rate-delete-repository';
import { saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import { goneWrite, type GoneResult } from './planned-write';
import { useGuardedDelete, useUndoRowDelete } from './read-then-write';

export interface DeleteTaxRateInput {
  taxRate: TaxRateRecord;
}

export interface UndoDeleteTaxRateInput {
  /** The bin item id `useDeleteTaxRate` returned. */
  itemId: string;
}

/** A rate already gone, a delete the guard refused (nothing written), or the bin item to Undo. */
export type DeleteTaxRateResult =
  GoneResult | { kind: 'deleted'; itemId: string } | { kind: 'refused'; usage: TaxRateUsage };

/**
 * Deletes a Tax Rate no Entry and no Recently Deleted item uses. It reads the use, runs the
 * domain guard and writes only when the guard allows it; the same guard in SQL holds the write
 * back if something starts using the rate in between.
 */
export function useDeleteTaxRate(): UseMutationResult<
  DeleteTaxRateResult,
  DbError,
  DeleteTaxRateInput
> {
  return useGuardedDelete<DeleteTaxRateInput, DeleteTaxRateResult>(
    async (client, { taxRate }, now) => {
      const key = saveKeys.taxRateAction(newId());
      const plan = await planTaxRateDelete(client, taxRate, now, newId());
      if (plan.kind === 'gone') return goneWrite(key);
      if (plan.kind === 'refused') return { key, statements: [], result: plan };
      return {
        key,
        statements: plan.statements,
        result: { kind: 'deleted', itemId: plan.itemId },
      };
    },
    (client, { taxRate }, result) =>
      result.kind === 'deleted'
        ? heldBack(client, 'tax_rates', taxRate.id, result.itemId)
        : Promise.resolve(false),
    BIN_REFRESH,
  );
}

/** Undoes a Tax Rate delete while its Recently Deleted item is present. */
export function useUndoDeleteTaxRate(): UseMutationResult<void, DbError, UndoDeleteTaxRateInput> {
  return useUndoRowDelete(undoDeleteTaxRateStatements, BIN_REFRESH);
}
