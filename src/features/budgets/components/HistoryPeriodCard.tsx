import { MoneyAmount, ProgressMeter, usePercentLabel } from '@/components/domain';
import { Badge } from '@/components/ui/badge';
import type { Budget } from '@/domain';
import { cn } from 'cn';
import { Link } from 'react-router';

import { historyCardId } from '../model/history-trend';
import { CURRENT_PERIOD_TEXT } from '../model/budget-detail-text';
import type { HistoryCard } from '../model/history-cards';
import { StatusBadge } from './StatusBadge';

/** One period: its range, what counted, what is left, the meter and the status; opens that period (story 102). */
export function HistoryPeriodCard({
  budget,
  card,
  active,
  scrollMargin,
}: {
  budget: Budget;
  card: HistoryCard;
  /** The trend's chosen period: ringed and `aria-current`. */
  active: boolean;
  /** The sticky trend's height, so a scrolled-to card is not hidden behind it. */
  scrollMargin: number;
}) {
  const { meter } = card;
  const label = usePercentLabel(meter?.percent ?? null);
  return (
    <li id={historyCardId(card.key)} style={{ scrollMarginTop: scrollMargin }}>
      <Link
        to={card.to}
        aria-current={active ? 'true' : undefined}
        className={cn(
          'flex flex-col gap-2 rounded-lg border p-3 outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50',
          active && 'ring-2 ring-primary',
        )}
      >
        <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="font-medium">{card.range}</span>
          {card.current && <Badge variant="secondary">{CURRENT_PERIOD_TEXT}</Badge>}
        </span>
        <span className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
          <span className="flex flex-col">
            <span className="text-muted-foreground">{card.spentLabel}</span>
            <MoneyAmount value={card.spent} currency={budget.currency} />
          </span>
          <span className="flex flex-col">
            <span className="text-muted-foreground">{card.remainingLabel}</span>
            <MoneyAmount
              value={card.remaining}
              currency={budget.currency}
              className={cn(card.red && 'text-destructive')}
            />
          </span>
        </span>
        {meter !== null && (
          <>
            <ProgressMeter
              ratio={meter.ratio}
              band={meter.band}
              warning={meter.warning}
              label={label}
              name={card.range}
            />
            {meter.status !== null && (
              <span>
                <StatusBadge status={meter.status} />
              </span>
            )}
          </>
        )}
      </Link>
    </li>
  );
}
