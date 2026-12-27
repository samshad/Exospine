import { TooLargeNotice, useFormatting } from '@/components/domain';
import { totalAmountText } from '@/components/domain/too-large';
import { ALL_BOOKS_SCOPE, type ReportTotals, reportTotalsTooLarge } from '@/domain';

import { reportFigures } from '../model/report-figures';
import { CategoryTiles } from './CategoryTiles';

/** Totals per currency (story 54): money tiles, then the tax tiles while Tax is on; Net and Net tax bold. */
export function ReportTiles({
  totals,
  taxOn,
}: {
  totals: readonly ReportTotals[];
  taxOn: boolean;
}) {
  const { settings, findCurrency } = useFormatting();
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {reportTotalsTooLarge(totals) && <TooLargeNotice scope={ALL_BOOKS_SCOPE} />}
      {totals.map((total) => (
        <div key={total.currency} className="flex min-w-0 flex-col gap-2">
          {totals.length > 1 && <h3 className="text-sm font-medium">{total.currency}</h3>}
          <CategoryTiles
            tiles={reportFigures(total, taxOn, (amount) =>
              totalAmountText(amount, findCurrency(total.currency), { settings }),
            )}
          />
        </div>
      ))}
    </div>
  );
}
