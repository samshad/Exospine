import { Button } from '@/components/ui/button';

import { useBackupReminder } from './use-backup-reminder';

/** Shown on every page when this Device's changes have gone 14 days without a downloaded Backup. */
export function BackupReminderBanner() {
  const { text, busy, backUp, later } = useBackupReminder();
  if (text === null) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-muted px-4 py-2 text-sm"
    >
      <span>{text}</span>
      <Button type="button" size="sm" disabled={busy} onClick={backUp}>
        Back up now
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={later}>
        Later
      </Button>
    </div>
  );
}
