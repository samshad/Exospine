import { MoneyAmount } from '@/components/domain';
import type { CurrencyCode, SummaryPart, SummaryRow } from '@/domain';
import { SUMMARY_TEXT } from '@/shared/lib/common-texts';
import { Fragment } from 'react';

function Figures({ parts, currency }: { parts: readonly SummaryPart[]; currency: CurrencyCode }) {
  return parts.map((part, i) => (
    <Fragment key={part.label}>
      {i > 0 && ' · '}
      {part.label}{' '}
      <MoneyAmount
        value={part.value}
        currency={currency}
        plusSign={part.plusSign}
        className={part.spending ? 'text-foreground' : ''}
      />
    </Fragment>
  ));
}

const INDENTED = 'ml-1 border-l-2 pl-3';

/**
 * Income, Expense and Net per currency over every match of the active search or filter. A
 * currency's corrections and tax lines sit indented under its own line, so they never read as the
 * next one.
 */
export function SummaryLine({ rows }: { rows: readonly SummaryRow[] }) {
  if (rows.length === 0) return null;
  return (
    <div aria-label={SUMMARY_TEXT} role="group" className="flex flex-col gap-2 text-sm">
      {rows.map((row) => (
        <div key={row.currency} className="grid gap-0.5">
          {row.parts.length > 0 && (
            <p>
              <Figures parts={row.parts} currency={row.currency} />
            </p>
          )}
          {row.corrections !== null && (
            <p className={INDENTED}>
              <Figures parts={row.corrections} currency={row.currency} />
            </p>
          )}
          {row.tax !== null && (
            // With no line of its own above, an indent would read as the currency before.
            <p className={row.parts.length > 0 ? INDENTED : undefined}>
              <Figures parts={row.tax} currency={row.currency} />
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
