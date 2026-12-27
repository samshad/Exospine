import { utcMillis, type UtcMillis } from '../dates/instant';

/**
 * The stamp rule: `now`, but at least 1 ms after `stored`, so a change or a Delete Marker beats the
 * stored row on every Device even when a clock runs fast (02 §5.2.5). SQL writes use `SET_STAMP`.
 */
export function nextStamp(now: UtcMillis, stored: number): UtcMillis {
  return utcMillis(Math.max(now, stored + 1));
}

/**
 * The change time for a restored row: `now`, but at least 1 ms after the item's Delete Marker, so
 * the restore beats the delete on every Device even when clocks disagree (02 §4.12.4).
 * `markerAt` is the marker's `deleted_at`.
 */
export function restoreStamp(markerAt: UtcMillis, now: UtcMillis): UtcMillis {
  return nextStamp(now, markerAt);
}
