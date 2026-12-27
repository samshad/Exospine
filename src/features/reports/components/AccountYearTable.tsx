import { MoneyAmount } from '@/components/domain/MoneyAmount';
import { ChartTable } from '@/components/domain/charts';
import type { CurrencyCode } from '@/domain';
import { MONTH_TEXT } from '@/shared/lib/common-texts';
import { Link } from 'react-router';

import type { YearRow } from '../model/account-year-data';
import { CHANGE_COLUMN_TEXT, CLOSING_COLUMN_TEXT } from '../model/account-year-texts';

/** The monthly table, always visible: each month links to that Account's ledger for it; tag and note wrap under the name. */
export function AccountYearTable({
  caption,
  rows,
  currency,
}: {
  caption: string;
  rows: readonly YearRow[];
  currency: CurrencyCode;
}) {
  return (
    <ChartTable
      className="table-fixed"
      caption={caption}
      columns={[MONTH_TEXT, CLOSING_COLUMN_TEXT, CHANGE_COLUMN_TEXT]}
      rows={rows.map((row) => ({
        key: row.key,
        cells: [
          <div key="month" className="flex flex-wrap items-baseline gap-x-2">
            <Link to={row.href} className="font-medium underline">
              {row.name}
            </Link>
            {row.tag !== null && <span className="text-xs">{row.tag}</span>}
            {row.note !== null && <span className="text-xs text-muted-foreground">{row.note}</span>}
          </div>,
          <MoneyAmount key="closing" value={row.closing} currency={currency} />,
          <MoneyAmount key="change" value={row.change} currency={currency} plusSign />,
        ],
      }))}
    />
  );
}
