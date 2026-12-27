import { MoneyAmount, ProgressMeter, usePercentLabel } from '@/components/domain';
import { type Budget, isTooLarge } from '@/domain';
import { cn } from 'cn';

import type { DetailBody } from '../model/budget-detail-data';
import { StatusBadge } from './StatusBadge';

/** The headline number (tap to switch Remaining and Spent), its limit and status, the meter and the pace line. */
export function BudgetHero({
  budget,
  body,
  onToggle,
}: {
  budget: Budget;
  body: DetailBody;
  onToggle: () => void;
}) {
  const { hero } = body;
  const tooLarge = isTooLarge(hero.lead) || isTooLarge(budget.amount);
  const label = usePercentLabel(body.percent);
  return (
    <section aria-label={budget.name} className="flex flex-col gap-3">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-fit flex-col items-start rounded-lg text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span className="text-sm text-muted-foreground">{hero.label}</span>
        <span className="text-4xl font-semibold">
          <MoneyAmount
            value={hero.lead}
            currency={budget.currency}
            className={cn(hero.exceeded && 'text-destructive')}
          />
        </span>
      </button>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span>
          {'of '}
          <MoneyAmount value={budget.amount} currency={budget.currency} />
        </span>
        {body.status !== null && !tooLarge && <StatusBadge status={body.status} />}
      </p>
      {!tooLarge && (
        <ProgressMeter
          ratio={body.ratio}
          band={body.band}
          warning={body.warning}
          scheduledRatio={body.scheduledRatio}
          markerRatio={body.markerRatio}
          label={label}
          name={budget.name}
        />
      )}
      {!tooLarge && body.pace !== null && (
        <p className="text-sm text-muted-foreground">
          {body.pace.before}
          <MoneyAmount value={body.pace.amount} currency={budget.currency} />
          {body.pace.after}
        </p>
      )}
      {body.refundNote !== null && (
        <p className="text-sm text-muted-foreground">{body.refundNote}</p>
      )}
    </section>
  );
}
