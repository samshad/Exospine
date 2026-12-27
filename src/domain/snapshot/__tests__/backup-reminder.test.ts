import { describe, expect, it } from 'vitest';

import { utcMillis } from '../../dates/instant';
import {
  BACKUP_REMINDER_AFTER_MS,
  BACKUP_SNOOZE_MS,
  backupReminder,
  type BackupReminderFacts,
  snoozeUntil,
} from '../backup-reminder';

const DAY = 86_400_000;
const NOW = utcMillis(Date.UTC(2026, 11, 15, 12));
const ago = (days: number) => utcMillis(NOW - days * DAY);
const facts = (over: Partial<BackupReminderFacts> = {}): BackupReminderFacts => ({
  lastBackupAt: null,
  firstEntryAt: ago(20),
  newestChangeAt: ago(1),
  snoozedUntil: null,
  ...over,
});
const run = (f: BackupReminderFacts) => backupReminder(f, NOW, 'UTC');

describe('backupReminder', () => {
  it('shows 14 days after the first Entry with no Backup', () => {
    expect(run(facts({ firstEntryAt: ago(14) }))).toEqual({ show: false });
    expect(run(facts({ firstEntryAt: utcMillis(NOW - BACKUP_REMINDER_AFTER_MS - 1) }))).toEqual({
      show: true,
      daysSinceBackup: null,
    });
    expect(run(facts())).toEqual({ show: true, daysSinceBackup: null });
  });

  it('shows when changes followed a Backup over 14 days old, with N calendar days', () => {
    expect(run(facts({ lastBackupAt: ago(20), newestChangeAt: ago(3) }))).toEqual({
      show: true,
      daysSinceBackup: 20,
    });
    // 14 days and 1 hour apart: 15 calendar days in UTC, 14 in Dhaka (UTC+6).
    const near = {
      lastBackupAt: utcMillis(Date.UTC(2026, 10, 30, 23, 30)),
      newestChangeAt: ago(1),
    };
    const at = utcMillis(Date.UTC(2026, 11, 15, 0, 30));
    expect(backupReminder(facts(near), at, 'UTC')).toEqual({ show: true, daysSinceBackup: 15 });
    expect(backupReminder(facts(near), at, 'Asia/Dhaka')).toEqual({
      show: true,
      daysSinceBackup: 14,
    });
  });

  it('hides with no Entries', () => {
    expect(run(facts({ firstEntryAt: null, newestChangeAt: ago(30) }))).toEqual({ show: false });
  });

  it('hides with no change since the last Backup, however old', () => {
    expect(run(facts({ lastBackupAt: ago(90), newestChangeAt: ago(90) }))).toEqual({ show: false });
    expect(run(facts({ lastBackupAt: ago(90), newestChangeAt: ago(100) }))).toEqual({
      show: false,
    });
    expect(run(facts({ lastBackupAt: ago(90), newestChangeAt: null }))).toEqual({ show: false });
  });

  it('hides until the snooze ends', () => {
    expect(run(facts({ snoozedUntil: utcMillis(NOW + 1) }))).toEqual({ show: false });
    expect(run(facts({ snoozedUntil: NOW }))).toEqual({ show: true, daysSinceBackup: null });
    expect(snoozeUntil(NOW)).toBe(NOW + BACKUP_SNOOZE_MS);
  });

  it('hides within 14 days', () => {
    expect(run(facts({ lastBackupAt: ago(10), newestChangeAt: ago(1) }))).toEqual({ show: false });
  });
});
