import { formatPercent, type ProgressBand } from '@/domain';

import { useFormatting } from './formatting-context';

/** What the meter draws, all as fractions of the track (0 to 1). */
export interface MeterShape {
  readonly fill: number;
  /** Where the ghost segment starts (the fill's end) and how wide it is; never past the track. */
  readonly ghostWidth: number;
  /** The today marker's position, or null for none. */
  readonly marker: number | null;
  /** The progressbar value (whole percent, held to 0 to 100), or null when there is no share. */
  readonly valueNow: number | null;
  readonly showBadge: boolean;
  readonly showIcon: boolean;
}

function clamp01(percent: number): number {
  return Math.min(1, Math.max(0, percent / 100));
}

/** A drawing fraction as a CSS percent in hundredths, without float noise (0.29 is "29%", not "28.999999999999996%"). */
export function cssPercent(fraction: number): string {
  return `${String(Math.round(fraction * 10000) / 100)}%`;
}

/** Percent inputs to drawing fractions. The real number is shown by the caller, never clamped. */
export function meterShape(
  ratio: number | null,
  band: ProgressBand | null,
  scheduledRatio: number | null,
  markerRatio: number | null,
): MeterShape {
  const fill = ratio === null ? 0 : clamp01(ratio);
  const ghost = scheduledRatio === null ? 0 : clamp01(scheduledRatio);
  return {
    fill,
    ghostWidth: Math.min(ghost, 1 - fill),
    marker: markerRatio === null ? null : clamp01(markerRatio),
    valueNow: ratio === null ? null : Math.round(fill * 100),
    showBadge: ratio !== null && (band === 'warning' || band === 'over'),
    showIcon: band === 'warning',
  };
}

/** The meter's badge percent as the person's settings write it ("74.5%"), or null when there is no share. */
export function usePercentLabel(percent: number | null): string | null {
  const { settings, marks } = useFormatting();
  return percent === null ? null : formatPercent(percent, settings.percentPrecision, marks);
}
