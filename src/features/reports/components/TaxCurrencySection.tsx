import { useFormatting } from '@/components/domain';
import { totalAmountText } from '@/components/domain/too-large';
import { Badge } from '@/components/ui/badge';
import type { Book, Category, TaxPeriodBlock, TotalAmount } from '@/domain';

import {
  BOOK_COLUMNS,
  breakdownRows,
  byBookRows,
  taxBreakdownNames,
} from '../model/tax-report-breakdowns';
import { taxSplits } from '../model/tax-report-charts';
import {
  LABEL_COLUMNS,
  labelRows,
  type TaxSectionShape,
  taxTiles,
} from '../model/tax-report-tiles';
import {
  BUSINESS_ONLY_NOTE_TEXT,
  BY_BOOK_NOTE_TEXT,
  BY_BOOK_TEXT,
  BY_TAX_TEXT,
  TAX_INCLUDED_NOTE_TEXT,
} from '../model/tax-report-texts';
import { CategoryTiles } from './CategoryTiles';
import { ReportFigureRows } from './ReportFigureRows';
import { TaxFigureTable } from './TaxFigureTable';
import { TaxSplitCharts } from './TaxSplitCharts';

/** One currency's part of the Tax Report: the note, tiles, "By tax", charts, "By Book" and breakdowns. */
export function TaxCurrencySection({
  block,
  shape,
  showsBadge,
  wide,
  books,
  categories,
  categoriesOn,
}: {
  block: TaxPeriodBlock;
  shape: TaxSectionShape;
  showsBadge: boolean;
  wide: boolean;
  books: readonly Book[];
  categories: readonly Category[];
  categoriesOn: boolean;
}) {
  const { settings, marks, findCurrency } = useFormatting();
  const format = (amount: TotalAmount) =>
    totalAmountText(amount, findCurrency(block.currency), { settings });
  const names = taxBreakdownNames(categories, books, marks);
  return (
    <section aria-label={block.currency} className="flex min-w-0 flex-col gap-2">
      {showsBadge && (
        <Badge variant="outline" className="self-start">
          {block.currency}
        </Badge>
      )}
      <p className="text-sm text-muted-foreground">
        {shape.showsReturn ? BUSINESS_ONLY_NOTE_TEXT : TAX_INCLUDED_NOTE_TEXT}
      </p>
      <CategoryTiles tiles={taxTiles(block, shape, format)} />
      {block.labels.length > 0 && (
        <TaxFigureTable
          label={BY_TAX_TEXT}
          columns={LABEL_COLUMNS}
          rows={labelRows(block, format)}
          wide={wide}
        />
      )}
      <TaxSplitCharts splits={taxSplits(block.figures, shape, format)} />
      <TaxFigureTable
        label={BY_BOOK_TEXT}
        columns={BOOK_COLUMNS}
        rows={byBookRows(block, names, format)}
        wide={wide}
      />
      <p className="text-sm text-muted-foreground">{BY_BOOK_NOTE_TEXT}</p>
      <ReportFigureRows rows={breakdownRows(block, names, format, categoriesOn)} />
    </section>
  );
}
