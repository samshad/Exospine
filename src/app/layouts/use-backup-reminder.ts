import { useBackupReminderFacts, useBackupRestore, useSetDevicePreference } from '@/db';
import { useDeviceClock } from '@/components/domain';
import { backupReminder, snoozeUntil, utcMillis } from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { downloadBackupOrSay } from '@/shared/lib/download-backup-or-say';
import { useState } from 'react';

export const NO_BACKUP_TEXT = 'Your data lives only on this device. No Backup yet.';

function lastBackupText(days: number): string {
  return `Your data lives only on this device. Last Backup: ${String(days)} days ago.`;
}

export interface BackupReminderHandle {
  /** The banner line, or null while the reminder is not due. */
  readonly text: string | null;
  readonly busy: boolean;
  readonly backUp: () => void;
  readonly later: () => void;
}

/** The Backup Reminder (#23): its line, and the two ways to dismiss it. */
export function useBackupReminder(): BackupReminderHandle {
  const facts = useBackupReminderFacts();
  const { timeZone } = useDeviceClock();
  const { isExporting, downloadBackup } = useBackupRestore();
  const setPreference = useSetDevicePreference();
  // The facts read the tap was made on: while it is still the current read the banner stays hidden;
  // once the facts refetch the rule decides again.
  const [hiddenAt, setHiddenAt] = useState<number | null>(null);

  const now = utcMillis(deviceNow());
  const shown =
    facts.data !== undefined && hiddenAt !== facts.dataUpdatedAt
      ? backupReminder(facts.data, now, timeZone)
      : { show: false as const };

  const text = !shown.show
    ? null
    : shown.daysSinceBackup === null
      ? NO_BACKUP_TEXT
      : lastBackupText(shown.daysSinceBackup);

  function backUp(): void {
    setHiddenAt(facts.dataUpdatedAt);
    void downloadBackupOrSay(downloadBackup).then((downloaded) => {
      if (!downloaded) setHiddenAt(null);
    });
  }

  function later(): void {
    setHiddenAt(facts.dataUpdatedAt);
    setPreference.mutate(
      { key: 'backupReminderSnoozedUntil', value: String(snoozeUntil(now)) },
      {
        onError: () => {
          setHiddenAt(null);
        },
      },
    );
  }

  return { text, busy: isExporting, backUp, later };
}
