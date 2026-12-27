/** The overflow line of an Overview card that shows only part of its rows: "+3 more". */
export const moreText = (n: number): string => `+${String(n)} more`;

/** The overflow link of a card whose full list lives in Plan: "+3 more in Plan". */
export const moreInPlanText = (n: number): string => `${moreText(n)} in Plan`;

/** The line of an Overview card whose pinned list is empty. */
export const NOTHING_PINNED_TEXT = 'Nothing pinned. Pin one in Plan.';

/**
 * The empty text of a pinned-list card with no rows: `none` when nothing exists at all,
 * `pinnedButHidden` when something is pinned but none of it shows, else `NOTHING_PINNED_TEXT`.
 */
export function pinnedEmptyText(input: {
  total: number;
  anyPinned: boolean;
  none: string;
  pinnedButHidden: string;
}): string {
  if (input.total === 0) return input.none;
  return input.anyPinned ? input.pinnedButHidden : NOTHING_PINNED_TEXT;
}
