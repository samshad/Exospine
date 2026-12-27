import { Badge } from '@/components/ui/badge';

import type { TaxedEntryRowData } from '../model/taxed-entry-row';
import { PRE_TAX_TEXT } from '../model/tax-report-texts';

/** A typed name or label wraps inside its badge, so it never widens a narrow screen. */
const BADGE_WRAP = 'max-w-full min-w-0 shrink rounded-lg whitespace-normal wrap-anywhere';

function Figure({ label, amount }: { label: string; amount: string }) {
  return (
    <span>
      <span className="text-muted-foreground">{label}</span>{' '}
      <span className="font-medium tabular-nums">{amount}</span>
    </span>
  );
}

/** One taxed Entry: what it was, then its figures; from sm the figures sit at the right. */
export function TaxedEntryRow({ row, onOpen }: { row: TaxedEntryRowData; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full min-w-0 flex-col gap-2 px-3 py-3 text-left hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none sm:flex-row sm:items-start sm:justify-between sm:gap-4"
    >
      <span className="flex min-w-0 flex-col items-start gap-1 sm:flex-1">
        <span className="max-w-full min-w-0 font-medium wrap-anywhere">{row.title}</span>
        <span className="text-xs text-muted-foreground">{row.date}</span>
        {row.book !== null && (
          <Badge variant="secondary" className={BADGE_WRAP}>
            {row.book}
          </Badge>
        )}
        <span className="flex max-w-full min-w-0 flex-wrap gap-1">
          <Badge variant="outline" className={BADGE_WRAP}>
            {row.taxBadge}
          </Badge>
          {row.refundBadge !== null && (
            <Badge variant="outline" className={BADGE_WRAP}>
              {row.refundBadge}
            </Badge>
          )}
        </span>
      </span>
      <span className="flex min-w-0 flex-col text-sm sm:shrink-0 sm:items-end sm:text-right">
        {row.preTax !== null && <Figure label={PRE_TAX_TEXT} amount={row.preTax} />}
        <Figure label={row.taxWord} amount={row.tax} />
      </span>
    </button>
  );
}
