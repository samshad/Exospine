import type { UtcMillis } from '../dates/instant';
import { oneOf } from '../one-of';
import type { RecentlyDeletedItem } from './item';

export const RETENTION_CHOICES = [7, 15, 30] as const;
export type RetentionDays = (typeof RETENTION_CHOICES)[number];
export const DEFAULT_RETENTION_DAYS: RetentionDays = 30;

const DAY_MS = 86_400_000;

/** A stored value that is not 7, 15 or 30 (missing, text, other numbers) reads as 30. */
export function parseRetention(raw: unknown): RetentionDays {
  const days = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
  return oneOf(RETENTION_CHOICES, days) ?? DEFAULT_RETENTION_DAYS;
}

/** Gone from the page once `days` full days have passed; the exact boundary counts as expired. */
export function isExpired(
  item: Pick<RecentlyDeletedItem, 'deletedAt'>,
  days: number,
  now: UtcMillis,
): boolean {
  return item.deletedAt + days * DAY_MS <= now;
}

/**
 * The items changing "Keep for" from `saved` to `days` would delete with markers right now: none
 * unless `days` is shorter, and only items still shown under `saved` (those already expired under
 * `saved` are purged without markers, so they are never counted or confirmed).
 */
export function removedByShortening<T extends Pick<RecentlyDeletedItem, 'deletedAt'>>(
  items: readonly T[],
  saved: number,
  days: number,
  now: UtcMillis,
): T[] {
  if (days >= saved) return [];
  return items.filter((item) => !isExpired(item, saved, now) && isExpired(item, days, now));
}
