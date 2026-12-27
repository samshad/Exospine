import { MoneyAmount, useFormatting } from '@/components/domain';
import { Badge } from '@/components/ui/badge';
import { formatMoneyDisplay, type MinorUnits, type TaxSide } from '@/domain';
import { cn } from 'cn';
import type { ReactNode } from 'react';

import type { LedgerRow } from '../model/ledger-data';
import { shownAmount } from '../model/ledger-tax';
import { ledgerColumns, ledgerTaxColumns } from '../model/ledger-texts';

/** A line's amount with the Entry's sign and colour. */
function Amount({ row, amount }: { row: LedgerRow; amount: MinorUnits }) {
  const { settings, findCurrency } = useFormatting();
  const { currency } = row.entry;
  const { value, plusSign } = shownAmount(row, amount);
  // A paired Transfer is unsigned and uncoloured, as in the Entries list.
  return plusSign ? (
    <MoneyAmount value={value} currency={currency} plusSign />
  ) : (
    <span>{formatMoneyDisplay(value, findCurrency(currency), { settings })}</span>
  );
}

/** The tax of a line, in the column of its side only. */
function Tax({ row, side }: { row: LedgerRow; side: TaxSide }) {
  const { settings, findCurrency } = useFormatting();
  return row.tax?.side === side
    ? formatMoneyDisplay(row.tax.amount, findCurrency(row.entry.currency), { settings })
    : null;
}

// Widths with Tax on: narrower from 928 px, roomier from 1280 px.
const PLAIN = {
  pad: 'px-3',
  day: 'w-16',
  account: '',
  total: 'w-40',
  money: '',
};
const TAXED = {
  pad: 'px-2 xl:px-3',
  day: 'w-12 xl:w-16',
  account: 'w-36 xl:w-56',
  total: 'w-32 xl:w-40',
  money: 'wrap-anywhere',
};

/**
 * The wide ledger: Day, Description, Account and Total in a scroll box of its own; with Tax on,
 * Pre-tax, Tax paid and Tax collected stand before Total. `end` follows the last row inside the box.
 */
export function LedgerTable({
  rows,
  taxOn,
  onOpen,
  end,
}: {
  rows: readonly LedgerRow[];
  taxOn: boolean;
  onOpen: (id: string) => void;
  end: ReactNode;
}) {
  const [day, description, account, total] = ledgerColumns();
  const [preTax, paid, collected] = ledgerTaxColumns();
  const size = taxOn ? TAXED : PLAIN;
  const cell = cn(size.pad, 'py-2');
  const moneyCell = cn(cell, 'text-right', size.money);
  const head = cn(cell, 'font-medium');
  const amountHead = cn(cell, 'text-right font-medium');
  const taxHead = cn('w-28 xl:w-36', amountHead);
  return (
    <div className="max-h-[calc(100dvh-20rem)] min-h-64 overflow-auto rounded-md border">
      <table className="w-full table-fixed text-sm">
        <thead className="sticky top-0 bg-background text-left text-muted-foreground">
          <tr className="border-b">
            <th className={cn(size.day, head)}>{day}</th>
            <th className={head}>{description}</th>
            <th className={cn(size.account, head)}>{account}</th>
            {taxOn && (
              <>
                <th className={cn(size.total, amountHead)}>{preTax}</th>
                <th className={taxHead}>{paid}</th>
                <th className={taxHead}>{collected}</th>
              </>
            )}
            <th className={cn(size.total, amountHead)}>{total}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.key}
              className="cursor-pointer border-b last:border-b-0 hover:bg-accent"
              onClick={() => {
                onOpen(row.entry.id);
              }}
            >
              <td className={cn(cell, 'tabular-nums')}>{row.day}</td>
              <td className={cell}>
                <button
                  type="button"
                  className="flex max-w-full items-center gap-2 text-left focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <span className="truncate">{row.description}</span>
                  {row.tag !== null && <Badge variant="outline">{row.tag}</Badge>}
                </button>
              </td>
              <td className={cn('truncate', cell)}>{row.account}</td>
              {taxOn && (
                <>
                  <td className={moneyCell}>
                    {row.preTax !== null && <Amount row={row} amount={row.preTax} />}
                  </td>
                  <td className={moneyCell}>
                    <Tax row={row} side="paid" />
                  </td>
                  <td className={moneyCell}>
                    <Tax row={row} side="collected" />
                  </td>
                </>
              )}
              <td className={moneyCell}>
                <Amount row={row} amount={row.entry.amount} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {end}
    </div>
  );
}
