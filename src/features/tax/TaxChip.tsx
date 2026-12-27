import type { BookScope } from '@/domain';

import { TaxChipView } from './components/TaxChipView';
import { useTaxChip } from './hooks/use-tax-chip';
import { useTaxChipBook, useTaxChipSwitch } from './hooks/use-tax-chip-gate';

type ChipBook = NonNullable<ReturnType<typeof useTaxChipBook>>;

function TaxChipFigures({ books, pick }: ChipBook) {
  return <TaxChipView state={useTaxChip(books, pick)} />;
}

function TaxChipWhileTaxOn({ books, pick }: ChipBook) {
  const taxOn = useTaxChipSwitch();
  if (taxOn.status === 'error') return <TaxChipView state={taxOn} />;
  if (taxOn.status === 'loading' || !taxOn.data) return null;
  return <TaxChipFigures books={books} pick={pick} />;
}

/**
 * The Tax Chip of Overview. It reads in steps: nothing past the Books on Home, nothing past the Tax
 * switch with Tax off.
 */
export function TaxChip({ scope }: { scope: BookScope }) {
  const book = useTaxChipBook(scope);
  return book === null ? null : <TaxChipWhileTaxOn {...book} />;
}
