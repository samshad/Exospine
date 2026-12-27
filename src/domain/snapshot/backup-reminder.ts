import { daysBetween } from '../dates/civil-date';
import { todayIn, utcMillis, type UtcMillis } from '../dates/instant';

/** The reminder shows once a Backup, or the first Entry, is older than this (GLOSSARY "Backup Reminder", #23). */
export const BACKUP_REMINDER_AFTER_MS = 14 * 86_400_000;

/** "Remind me later" hides the reminder for this long. */
export const BACKUP_SNOOZE_MS = 7 * 86_400_000;

/** What the Backup Reminder needs to know, read once from the Device. */
export interface BackupReminderFacts {
  readonly lastBackupAt: UtcMillis | null;
  readonly firstEntryAt: UtcMillis | null;
  readonly newestChangeAt: UtcMillis | null;
  readonly snoozedUntil: UtcMillis | null;
}

export type BackupReminder =
  { readonly show: false } | { readonly show: true; readonly daysSinceBackup: number | null };

/**
 * Whether the Backup Reminder shows (GLOSSARY "Backup Reminder", #23): this Device has
 * changes and its last downloaded Backup, or with none its first Entry, is over 14 days old,
 * and it is not snoozed. `daysSinceBackup` counts whole calendar days in `timeZone`, or is
 * null when no Backup was ever downloaded.
 */
export function backupReminder(
  facts: BackupReminderFacts,
  now: UtcMillis,
  timeZone: string,
): BackupReminder {
  const { lastBackupAt, firstEntryAt, newestChangeAt, snoozedUntil } = facts;
  if (firstEntryAt === null) return { show: false };
  if (snoozedUntil !== null && now < snoozedUntil) return { show: false };
  const reference = lastBackupAt ?? firstEntryAt;
  if (now - reference <= BACKUP_REMINDER_AFTER_MS) return { show: false };
  if (lastBackupAt !== null && (newestChangeAt === null || newestChangeAt <= lastBackupAt)) {
    return { show: false };
  }
  return {
    show: true,
    daysSinceBackup:
      lastBackupAt === null
        ? null
        : daysBetween(todayIn(lastBackupAt, timeZone), todayIn(now, timeZone)),
  };
}

/** A stored time (digit text or number) as UtcMillis; anything but a non-negative safe integer reads as null. */
export function storedMillis(value: string | number | null): UtcMillis | null {
  if (value === null) return null;
  const n = typeof value === 'number' ? value : /^\d+$/.test(value) ? Number(value) : Number.NaN;
  return Number.isSafeInteger(n) && n >= 0 ? utcMillis(n) : null;
}

/** A time as the text a device preference stores; `storedMillis` reads it back. */
export function millisToStored(millis: UtcMillis): string {
  return String(millis);
}

/** The end of a snooze that starts now. */
export function snoozeUntil(now: UtcMillis): UtcMillis {
  return utcMillis(now + BACKUP_SNOOZE_MS);
}
