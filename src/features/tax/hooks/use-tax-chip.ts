import { chartText, useDeviceToday, useFormatting } from '@/components/domain';
import { taxReportNarrowing, useBreakdownGroups, useTaxOpeningReads } from '@/db/reports';
import {
  type Book,
  EMPTY_FILTER,
  narrowedTo,
  type TaxBookPick,
  taxPeriodChip,
  taxPeriodChipTarget,
} from '@/domain';
import { loadState, type LookupRead } from '@/shared/lib/load-status';

import { type TaxChipContent, taxChipTexts } from '../model/tax-chip';

/** What the Tax Chip reads and says; null when no Book counts. */
export function useTaxChip(
  books: readonly Book[],
  pick: TaxBookPick,
): LookupRead<TaxChipContent | null> {
  const today = useDeviceToday();
  const { settings, findCurrency } = useFormatting();
  const opened = useTaxOpeningReads({ books, pick, today });
  const target = opened.opening === null ? null : taxPeriodChipTarget(opened.opening, pick);
  // A new period or Book is a new read with no answer yet, so the old amount never stays beside it.
  const groups = useBreakdownGroups(
    narrowedTo(EMPTY_FILTER, target?.period ?? null),
    taxReportNarrowing(target?.pick ?? pick, books, 'counted'),
    target !== null,
  );
  const reads = target === null ? opened.reads : [...opened.reads, groups];
  const { status, retry } = loadState(reads);
  if (status === 'error') return { status, retry };
  const { filings, taxed } = opened;
  if (status === 'loading' || filings === undefined || taxed === undefined) {
    return { status: 'loading' };
  }
  if (target === null || groups.data === undefined) return { status: 'read', data: null };
  const chip = taxPeriodChip({ target, books, filings, taxed, groups: groups.data, today });
  const texts = taxChipTexts({
    target,
    chip,
    books,
    amountText: (currency, amount) =>
      chartText(findCurrency(currency), settings).amountText(amount),
  });
  return { status: 'read', data: { ...texts, period: target.period, pick: target.pick, today } };
}
