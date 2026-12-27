import {
  planSaveTaxFiling,
  savedTaxFilingResult,
  type SaveTaxFilingInput,
  type SaveTaxFilingResult,
} from '../repositories/tax-filing-save-repository';
import { saveKeys } from '../save/save-keys';
import { queryKeys } from './query-keys';
import { useReadThenWrite } from './read-then-write';

/**
 * Saves a new or edited Tax Filing. One return gives one record however often it is saved, tried
 * again or kept for later; a save that may not happen answers why, with nothing written.
 */
export const useSaveTaxFiling = () =>
  useReadThenWrite<SaveTaxFilingInput, SaveTaxFilingResult>(
    async (client, input, now) => ({
      key:
        input.replaceFigures === undefined
          ? saveKeys.taxFiling(input.filing.id)
          : saveKeys.taxFilingFigures(input.filing.id),
      ...(await planSaveTaxFiling(client, input, now)),
    }),
    [queryKeys.taxFilings],
    savedTaxFilingResult,
  );
