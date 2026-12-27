import { TooLargeNotice, useFormatting } from '@/components/domain';
import { ALL_BOOKS_SCOPE } from '@/domain';
import { totalAmountText } from '@/components/domain/too-large';

import { type CompareData, compareRows } from '../model/compare-view';
import { ReportFigureRows } from './ReportFigureRows';

/** Compare's figures (rule 14): per currency, a row per line with A, B and the signed Difference. */
export function CompareView({ compare }: { compare: CompareData }) {
  const { settings, findCurrency } = useFormatting();
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {compare.tooLarge && <TooLargeNotice scope={ALL_BOOKS_SCOPE} />}
      {compare.blocks.map((block) => (
        <section
          key={block.currency}
          aria-label={block.currency}
          className="flex min-w-0 flex-col gap-2"
        >
          {compare.blocks.length > 1 && <h3 className="text-sm font-medium">{block.currency}</h3>}
          <ReportFigureRows
            rows={compareRows(block, compare.names, (amount, currency, signed) =>
              totalAmountText(amount, findCurrency(currency), { settings, plusSign: signed }),
            )}
          />
        </section>
      ))}
    </div>
  );
}
