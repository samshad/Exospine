import { MoneyAmount } from '@/components/domain';
import {
  type CurrencyCode,
  type SummaryBlock as Figures,
  summaryRows,
  type TotalAmount,
} from '@/domain';
import { DUE_LATER_TEXT, OVERDUE_TEXT } from '@/shared/lib/common-texts';
import { BORROWED_TEXT, LENT_TEXT } from '@/shared/lib/loan-text';
import { scheduledPath } from '@/shared/lib/new-entry-address';
import { Link } from 'react-router';

import type { SummaryMode } from '../model/summary-data';
import { IN_WORD, NET_TOTAL_TEXT, OUT_WORD, TOTAL_SPENDING_TEXT } from '../model/summary-texts';

function Row({
  label,
  value,
  currency,
  plusSign = false,
  className = '',
}: {
  label: string;
  value: TotalAmount;
  currency: CurrencyCode;
  plusSign?: boolean;
  className?: string;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
      <dt>{label}</dt>
      <dd>
        <MoneyAmount value={value} currency={currency} plusSign={plusSign} className={className} />
      </dd>
    </div>
  );
}

/** "Overdue · in [x] · out [y]": a link to the Scheduled page, which holds the bills themselves. */
function WaitingRow({
  label,
  to,
  moneyIn,
  moneyOut,
  currency,
}: {
  label: string;
  to: string;
  moneyIn: TotalAmount;
  moneyOut: TotalAmount;
  currency: CurrencyCode;
}) {
  return (
    <div>
      <Link to={to} className="underline-offset-4 hover:underline">
        {label} · {IN_WORD} <MoneyAmount value={moneyIn} currency={currency} /> · {OUT_WORD}{' '}
        <MoneyAmount value={moneyOut} currency={currency} className="text-foreground" />
      </Link>
    </div>
  );
}

/** One currency's figures: the headline, then Income to Due later (the rows a person asks for in order). */
export function SummaryBlock({ block, mode }: { block: Figures; mode: SummaryMode }) {
  const { currency } = block;
  const net = mode === 'net';
  const [line] = summaryRows([{ ...block, correctionsIn: null, correctionsOut: null }]);
  return (
    <section
      aria-label={currency}
      className="flex min-w-0 flex-col gap-3 rounded-md border px-4 py-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-sm font-semibold">{currency}</h2>
        <p className="text-sm text-muted-foreground">
          {net ? NET_TOTAL_TEXT : TOTAL_SPENDING_TEXT}
        </p>
      </div>
      <p className="text-2xl font-semibold">
        <MoneyAmount
          value={net ? block.net : block.expense}
          currency={currency}
          plusSign={net}
          className="text-foreground"
        />
      </p>
      <dl className="flex flex-col gap-1 text-sm">
        {line?.parts.map((part) => (
          <Row
            key={part.label}
            label={part.label}
            value={part.value}
            currency={currency}
            plusSign={part.plusSign}
          />
        ))}
        {line?.tax?.map((part) => (
          <Row
            key={part.label}
            label={part.label}
            value={part.value}
            currency={currency}
            className={part.spending ? 'text-foreground' : ''}
          />
        ))}
        {block.lent !== null && <Row label={LENT_TEXT} value={block.lent} currency={currency} />}
        {block.borrowed !== null && (
          <Row label={BORROWED_TEXT} value={block.borrowed} currency={currency} />
        )}
      </dl>
      <div className="flex flex-col gap-1 border-t pt-3 text-sm">
        <WaitingRow
          label={OVERDUE_TEXT}
          to={scheduledPath(true)}
          moneyIn={block.overdueIn}
          moneyOut={block.overdueOut}
          currency={currency}
        />
        <WaitingRow
          label={DUE_LATER_TEXT}
          to={scheduledPath()}
          moneyIn={block.dueLaterIn}
          moneyOut={block.dueLaterOut}
          currency={currency}
        />
      </div>
    </section>
  );
}
