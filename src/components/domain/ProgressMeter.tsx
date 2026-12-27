import type { ProgressBand } from '@/domain';
import { cn } from 'cn';
import { TriangleAlertIcon } from 'lucide-react';

import { cssPercent, meterShape } from './progress-meter-model';

interface ProgressMeterProps {
  /** Whole percent of the amount that counted (may pass 100); null when there is no share. */
  ratio: number | null;
  band: ProgressBand | null;
  /** False for the over band of an Income Budget: the badge stays, the red goes (default true). */
  warning?: boolean;
  /** Percent of the amount still waiting as Scheduled; drawn as a ghost segment. */
  scheduledRatio?: number | null;
  /** Percent of the period gone, for the today marker; null for none. */
  markerRatio?: number | null;
  /** The percent text the badge shows, already in the user's Percentage precision. */
  label: string | null;
  /** The accessible name of the bar (the Budget's name). */
  name: string;
}

const FILL: Record<ProgressBand, string> = {
  normal: 'bg-primary',
  warning:
    'bg-amber-500 bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgb(255_255_255/0.35)_6px_12px)]',
  over: 'bg-destructive',
};

/**
 * A Budget's progress bar. Never colour alone: a warning adds an icon, striped fill and the percent
 * badge; over adds the badge on a red fill. The badge and icon sit on the line above the bar, so
 * the bar keeps its full width and its height does not change between states.
 */
export function ProgressMeter({
  ratio,
  band,
  warning = true,
  scheduledRatio = null,
  markerRatio = null,
  label,
  name,
}: ProgressMeterProps) {
  const shape = meterShape(ratio, band, scheduledRatio, markerRatio);
  const red = band === 'over' && warning;
  return (
    <div className="flex w-full flex-col gap-1">
      <div className="flex h-5 items-center justify-end gap-1 text-xs font-medium">
        {shape.showIcon && (
          <TriangleAlertIcon
            aria-hidden="true"
            data-testid="meter-warning-icon"
            className="size-4 text-amber-600 dark:text-amber-400"
          />
        )}
        {shape.showBadge && label !== null && (
          <span
            data-testid="meter-badge"
            className={cn(
              'rounded-full px-2 py-0.5',
              red && 'bg-destructive text-white',
              band === 'over' && !red && 'bg-primary/15 text-foreground',
              band !== 'over' && 'bg-amber-500/20 text-foreground',
            )}
          >
            {label}
          </span>
        )}
      </div>
      <div
        role="progressbar"
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shape.valueNow ?? undefined}
        aria-valuetext={label ?? undefined}
        className="relative h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          data-testid="meter-fill"
          data-band={band ?? 'none'}
          className={cn(
            'absolute inset-y-0 left-0',
            band === null || (band === 'over' && !warning) ? 'bg-primary' : FILL[band],
          )}
          style={{ width: cssPercent(shape.fill) }}
        />
        {shape.ghostWidth > 0 && (
          <div
            data-testid="meter-ghost"
            className="absolute inset-y-0 border border-dashed border-primary/60 bg-primary/20"
            style={{ left: cssPercent(shape.fill), width: cssPercent(shape.ghostWidth) }}
          />
        )}
        {shape.marker !== null && (
          <div
            data-testid="meter-marker"
            className="absolute inset-y-0 w-0.5 bg-foreground"
            style={{ left: cssPercent(shape.marker) }}
          />
        )}
      </div>
    </div>
  );
}
