import { MoneyAmount } from '@/components/domain';
import type { CurrencyCode } from '@/domain';
import { cn } from 'cn';

import type { MetricModel } from '../model/budget-detail-data';

/** Spent or Earned, Remaining or Overspent, Budget and (when waiting) Scheduled: a 2x2 grid when narrow. */
export function BudgetMetrics({
  metrics,
  currency,
}: {
  metrics: readonly MetricModel[];
  currency: CurrencyCode;
}) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {metrics.map((metric) => (
        <div key={metric.key} className="flex flex-col gap-0.5 rounded-lg border p-3">
          <dt className="text-xs text-muted-foreground">{metric.label}</dt>
          <dd className="text-base font-medium">
            <MoneyAmount
              value={metric.value}
              currency={currency}
              className={cn(metric.red && 'text-destructive')}
            />
          </dd>
        </div>
      ))}
    </dl>
  );
}
