import type { TaxRateId, TaxRateRecord, UtcMillis } from '@/domain';
import { newId } from '@/shared/lib/new-id';

import type { Statement } from '../client/db-client';
import {
  archiveTaxRateStatements,
  createTaxRateStatements,
  unarchiveTaxRateStatement,
  undoArchiveTaxRateStatements,
  updateTaxRateStatements,
} from '../repositories/tax-rates-repository';
import { type SaveKey, saveKeys } from '../save/save-keys';
import { usePlannedWrite, voidWrite } from './planned-write';
import { queryKeys } from './query-keys';

/** One write of one Tax Rate under the given key; each refreshes the rate list. */
function useTaxRateWrite<Input>(
  keyOf: (input: Input) => SaveKey,
  statements: (input: Input, now: UtcMillis) => Statement[],
) {
  return usePlannedWrite(
    (input: Input, now) => voidWrite(keyOf(input), statements(input, now)),
    [queryKeys.taxRates],
  );
}

/** A save is full state: a later save of the same rate replaces an unsaved earlier one. */
const saveKey = (rate: TaxRateRecord) => saveKeys.taxRate(rate.id);
/** Archive, Undo and unarchive are not full state: each has its own key, so none drops a Save. */
const freshActionKey = () => saveKeys.taxRateAction(newId());

export const useCreateTaxRate = () => useTaxRateWrite(saveKey, createTaxRateStatements);

export const useUpdateTaxRate = () => useTaxRateWrite(saveKey, updateTaxRateStatements);

export const useArchiveTaxRate = () =>
  useTaxRateWrite(freshActionKey, (id: TaxRateId, now) => archiveTaxRateStatements(id, now));

/** `rate` is the rate as it was before the archive; the default comes back only if still free. */
export const useUndoArchiveTaxRate = () =>
  useTaxRateWrite(freshActionKey, undoArchiveTaxRateStatements);

export const useUnarchiveTaxRate = () =>
  useTaxRateWrite(freshActionKey, (id: TaxRateId, now) => [unarchiveTaxRateStatement(id, now)]);
