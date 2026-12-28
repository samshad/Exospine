import { MoneyAmount, ProgressMeter, usePercentLabel } from '@/components/domain';
import { Badge } from '@/components/ui/badge';
import { type CurrencyCode, isTooLarge, type TotalAmount } from '@/domain';

export interface DetailMetric {
  readonly key: string;
  readonly label: string;
  readonly value: TotalAmount;
}

export interface DetailHeroProps {
  readonly name: string;
  readonly currency: CurrencyCode;
  /** The caption over the headline amount. */
  readonly headlineLabel: string;
  /** The headline amount; a tap on it runs `onToggle`. */
  readonly lead: TotalAmount;
  readonly targetLabel: string;
  readonly targetAmount: TotalAmount;
  /** Whole percent for the badge and the meter; null when too large. */
  readonly ratio: number | null;
  /** Extra badges after the percent one. */
  readonly badges: readonly string[];
  /** Where the meter's marker sits; null for none. */
  readonly markerRatio: number | null;
  readonly metrics: readonly DetailMetric[];
  /** The line under the meter, such as a deadline. */
  readonly statusLine?: string | null;
  readonly onToggle: () => void;
}

/** Three figures stand in one row; four stand two by two below `sm`. */
function DetailMetrics({
  metrics,
  currency,
}: {
  metrics: readonly DetailMetric[];
  currency: CurrencyCode;
}) {
  return (
    <dl
      className={
        metrics.length > 3
          ? 'grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3'
          : 'grid grid-cols-3 gap-2 sm:gap-3'
      }
    >
      {metrics.map((metric) => (
        <div
          key={metric.key}
          className="flex min-w-0 flex-col gap-0.5 rounded-lg border p-2 sm:p-3"
        >
          <dt className="text-xs text-muted-foreground">{metric.label}</dt>
          <dd className="text-sm font-medium break-words sm:text-base">
            <MoneyAmount value={metric.value} currency={currency} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The headline (tap to switch), percent badge, meter, status line and metric row of an item's page. */
export function DetailHero({
  name,
  currency,
  headlineLabel,
  lead,
  targetLabel,
  targetAmount,
  ratio,
  badges,
  markerRatio,
  metrics,
  statusLine = null,
  onToggle,
}: DetailHeroProps) {
  const percent = usePercentLabel(ratio);
  return (
    <>
      <section aria-label={name} className="flex flex-col gap-3">
        <button
          type="button"
          onClick={onToggle}
          className="flex w-fit max-w-full flex-col items-start rounded-lg text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span className="text-sm text-muted-foreground">{headlineLabel}</span>
          <span className="text-3xl font-semibold sm:text-4xl">
            <MoneyAmount value={lead} currency={currency} />
          </span>
        </button>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span>
            {`${targetLabel} `}
            <MoneyAmount value={targetAmount} currency={currency} />
          </span>
          {percent !== null && <Badge variant="secondary">{percent}</Badge>}
          {badges.map((badge) => (
            <Badge key={badge}>{badge}</Badge>
          ))}
        </p>
        {!isTooLarge(lead) && (
          <ProgressMeter
            ratio={ratio}
            band="normal"
            label={null}
            name={name}
            markerRatio={markerRatio}
          />
        )}
        {statusLine !== null && <p className="text-sm text-muted-foreground">{statusLine}</p>}
      </section>
      <DetailMetrics metrics={metrics} currency={currency} />
    </>
  );
}
