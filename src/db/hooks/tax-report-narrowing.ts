import {
  type Book,
  RETURN_ENTRY_KINDS,
  TAXED_ENTRY_KINDS,
  type TaxBookPick,
  taxBookIds,
} from '@/domain';

import type { ReportNarrowing } from '../repositories/report-narrowing-sql';

/**
 * The one narrowing of a Tax Report read: 'counted' is what the return's figures hold, 'taxed' the
 * Entries with tax in them.
 */
export function taxReportNarrowing(
  pick: TaxBookPick,
  books: readonly Book[],
  entries: 'counted' | 'taxed',
): ReportNarrowing {
  const counted = entries === 'counted';
  return {
    bookIds: taxBookIds(pick, books),
    tax: { kind: counted ? 'any' : 'with' },
    taxRate: null,
    kinds: counted ? RETURN_ENTRY_KINDS : TAXED_ENTRY_KINDS,
  };
}
