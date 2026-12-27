import { TooLargeNotice, useFormatting } from '@/components/domain';
import { totalAmountText } from '@/components/domain/too-large';
import { ALL_BOOKS_SCOPE, type ReportBreakdownRow, type ReportTotals } from '@/domain';

import { type FigureRow, reportFigures } from '../model/report-figures';
import type { ReportViewsData } from '../model/report-view-options';
import { ReportFigureRows } from './ReportFigureRows';

/** Breakdown (rule 13): per currency, a row of figures for each group and, nested, each Then by group. */
export function BreakdownView({ views }: { views: ReportViewsData }) {
  const { settings, findCurrency } = useFormatting();
  const figuresOf = (totals: ReportTotals) =>
    reportFigures(totals, views.taxOn, (amount) =>
      totalAmountText(amount, findCurrency(totals.currency), { settings }),
    ).map((tile) => ({ term: tile.title, value: tile.value, strong: tile.strong }));
  const rowOf = (row: ReportBreakdownRow): FigureRow => ({
    key: JSON.stringify(row.key),
    label: views.label(row.key),
    figures: figuresOf(row.totals),
    children: row.children.map(rowOf),
  });
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {views.rowNotice && <TooLargeNotice scope={ALL_BOOKS_SCOPE} />}
      {views.blocks.map((block) => (
        <section key={block.currency} className="flex min-w-0 flex-col gap-2">
          {views.blocks.length > 1 && <h3 className="text-sm font-medium">{block.currency}</h3>}
          <ReportFigureRows rows={block.rows.map(rowOf)} />
        </section>
      ))}
    </div>
  );
}
