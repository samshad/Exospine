/**
 * "Make it a tax payment" (#706) and its Undo. A screen calls `useMakeTaxPayment` of
 * `features/entries`, which also holds the row and the filed period while these wait.
 */
import type { Entry, TaxFilingId } from '@/domain';
import { newId } from '@/shared/lib/new-id';

import type { ReadClient } from '../client/db-client';
import { getEntry } from '../repositories/entries-repository';
import {
  type MadeTaxPayment,
  planMakeTaxPayment,
  planUndoMakeTaxPayment,
} from '../repositories/tax-convert-repository';
import { saveKeys } from '../save/save-keys';
import { LEDGER_REFRESH } from './ledger-refresh';
import { queryKeys } from './query-keys';
import { useReadThenWrite } from './read-then-write';

const REFRESH = [...LEDGER_REFRESH, queryKeys.budgets];

export interface MakeTaxPaymentInput {
  /** The saved row as the screen shows it. */
  readonly entry: Entry;
  readonly filingId: TaxFilingId;
}

/** `changed`: the row changed before the write landed, so nothing was written. */
export type MakeTaxPaymentResult =
  { readonly kind: 'made'; readonly undo: MadeTaxPayment } | { readonly kind: 'changed' };

export interface UndoTaxPaymentResult {
  readonly kind: 'undone' | 'changed';
}

const holds = async (client: ReadClient, row: Entry): Promise<boolean> => {
  const stored = await getEntry(client, row.id);
  return stored?.kind === row.kind && stored.taxFilingId === row.taxFilingId;
};

/** `onLate` hears the result of a change the Save Tracker kept, once it was saved after all. */
export function useMakeTaxPaymentWrite(onLate?: (result: MakeTaxPaymentResult) => void) {
  return useReadThenWrite(
    async (client, { entry, filingId }: MakeTaxPaymentInput, now) => {
      const { made, statement } = await planMakeTaxPayment(client, entry, filingId, now);
      const result: MakeTaxPaymentResult = { kind: 'made', undo: made };
      return {
        key: saveKeys.bulk(newId()),
        statements: [statement],
        result,
        filed: { verb: 'save', before: [made.before], after: [made.after], total: 1 },
      };
    },
    REFRESH,
    async (client, _input, result, { again }): Promise<MakeTaxPaymentResult> => {
      if (result.kind !== 'made') return result;
      const stored = await again(() => holds(client, result.undo.after));
      return stored ? result : { kind: 'changed' };
    },
    onLate,
  );
}

export function useUndoMakeTaxPaymentWrite(onLate?: (result: UndoTaxPaymentResult) => void) {
  return useReadThenWrite(
    async (client, made: MadeTaxPayment, now) => {
      const { statement } = await planUndoMakeTaxPayment(client, made, now);
      const result: UndoTaxPaymentResult = { kind: 'undone' };
      return { key: saveKeys.bulk(`undo:${newId()}`), statements: [statement], result };
    },
    REFRESH,
    async (client, made, _result, { again }): Promise<UndoTaxPaymentResult> => {
      const restored = await again(() => holds(client, made.before));
      return { kind: restored ? 'undone' : 'changed' };
    },
    onLate,
  );
}
