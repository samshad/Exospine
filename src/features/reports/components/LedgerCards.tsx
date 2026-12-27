import { EntryRow, useFormatting } from '@/components/domain';
import { type AmountBasis, type Book, formatMoneyDisplay, type MinorUnits } from '@/domain';

import { taxSideText } from '../model/custom-report-texts';
import type { LedgerRow } from '../model/ledger-data';
import { cardEntry, shownAmount } from '../model/ledger-tax';
import { LEDGER_TOTAL_TEXT, ledgerTaxColumns } from '../model/ledger-texts';

/** The card's extra line: the figure the card does not show above, and the tax. */
function TaxLine({ row, basis }: { row: LedgerRow; basis: AmountBasis }) {
  const { settings, findCurrency } = useFormatting();
  const currency = findCurrency(row.entry.currency);
  const [preTaxWord] = ledgerTaxColumns();
  const signed = (amount: MinorUnits) => {
    const { value, plusSign } = shownAmount(row, amount);
    return formatMoneyDisplay(value, currency, { settings, plusSign });
  };
  const { tax, preTax } = row;
  if (tax === null) return null;
  return (
    <span className="flex flex-wrap justify-end gap-x-3 text-xs text-muted-foreground">
      {preTax !== null && (
        <span className="wrap-anywhere">
          {basis === 'full'
            ? `${preTaxWord} ${signed(preTax)}`
            : `${LEDGER_TOTAL_TEXT} ${signed(row.entry.amount)}`}
        </span>
      )}
      <span className="wrap-anywhere">
        {`${taxSideText(tax.side)} ${formatMoneyDisplay(tax.amount, currency, { settings })}`}
      </span>
    </span>
  );
}

/** The narrow ledger: one card per line, its day of the month in front. */
export function LedgerCards({
  rows,
  books,
  taxOn,
  basis,
  onOpen,
}: {
  rows: readonly LedgerRow[];
  books: readonly Book[];
  taxOn: boolean;
  basis: AmountBasis;
  onOpen: (id: string) => void;
}) {
  return (
    <ul className="divide-y rounded-md border">
      {rows.map((row) => (
        <li key={row.key} className="flex items-center">
          <span className="w-8 shrink-0 pl-3 text-sm text-muted-foreground tabular-nums">
            {row.day}
          </span>
          <div className="min-w-0 flex-1">
            <EntryRow
              // A copy for drawing only: the press below takes the real Entry.
              entry={cardEntry(row, basis)}
              accountName={row.account}
              categoryName={row.categoryName}
              books={books}
              // A paired Transfer shows its arrow icon, so it needs no tag.
              tagLabel={row.pair === null ? row.tag : null}
              {...(row.pair === null ? {} : { pair: row.pair })}
              {...(taxOn && row.tax !== null
                ? { detail: <TaxLine row={row} basis={basis} /> }
                : {})}
              onOpen={() => {
                onOpen(row.entry.id);
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
