import { OwnPressButton } from '@/components/domain/SteadyButton';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useId, useState } from 'react';

/** What the box has to know about Sync. */
export interface RestoreSync {
  /** False until the Sync status is read: then `tied` means nothing yet. */
  readonly ready: boolean;
  /** This Device's data also goes to Google Drive, and from there to the other devices. */
  readonly tied: boolean;
}

interface RestoreBackupDialogProps {
  sync?: RestoreSync | undefined;
  open: boolean;
  fileName: string;
  hasEntries: boolean;
  isRestoring: boolean;
  /** Why the last press did not start; the file and the typed word are kept. */
  error: string | null;
  onCancel: () => void;
  onConfirm: (safetyBackup: boolean) => void;
}

/** Confirmation dialog for restoring a local v1 Backup snapshot with optional Safety Backup and typed RESTORE. */
export function RestoreBackupDialog({
  open,
  fileName,
  hasEntries,
  isRestoring,
  error,
  onCancel,
  onConfirm,
  sync = { ready: true, tied: false },
}: RestoreBackupDialogProps) {
  const { ready, tied } = sync;
  const [safetyBackup, setSafetyBackup] = useState(true);
  const [confirmText, setConfirmText] = useState('');
  const checkboxId = useId();
  const confirmInputId = useId();

  // What the box says changed: the word is typed again, under the new lines. Not while the
  // Restore runs, which the person has already confirmed.
  const says = !ready ? 'unknown' : tied ? 'tied' : 'untied';
  const [said, setSaid] = useState(says);
  if (said !== says && !isRestoring) {
    setSaid(says);
    setConfirmText('');
  }

  const canConfirm = ready && confirmText === 'RESTORE' && !isRestoring;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !isRestoring) onCancel();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Restore from Backup?</DialogTitle>
          <DialogDescription className="break-words">
            This replaces all local data and synced settings with {fileName}.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4" aria-busy={!ready}>
          {!ready && (
            <p role="status" className="text-sm text-muted-foreground">
              Checking Google Sync…
            </p>
          )}
          {ready && tied && (
            <div className="flex flex-col gap-1 text-sm break-words">
              <p>This also replaces the data on your other devices.</p>
              <p>A Safety Backup is saved to Google Drive first.</p>
            </div>
          )}
          {ready && !tied && hasEntries && (
            <label
              htmlFor={checkboxId}
              className="flex cursor-pointer items-center gap-2.5 text-sm"
            >
              <input
                id={checkboxId}
                type="checkbox"
                checked={safetyBackup}
                disabled={isRestoring}
                onChange={(event) => {
                  setSafetyBackup(event.target.checked);
                }}
                className="size-4 accent-primary"
              />
              <span>Download a Safety Backup of my current data first</span>
            </label>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor={confirmInputId} className="text-sm font-medium">
              Type RESTORE to confirm
            </label>
            <Input
              id={confirmInputId}
              value={confirmText}
              disabled={isRestoring}
              onChange={(event) => {
                setConfirmText(event.target.value);
              }}
              placeholder="RESTORE"
              autoComplete="off"
            />
          </div>
        </div>
        {error !== null && (
          <p role="alert" className="text-sm break-words text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isRestoring}
            onClick={onCancel}
            className="min-h-11"
          >
            Cancel
          </Button>
          <OwnPressButton
            variant="destructive"
            disabled={!canConfirm}
            className="min-h-11"
            onClick={() => {
              // A tied Device saves its Safety Backup to Drive: no file is downloaded as well.
              onConfirm(!tied && safetyBackup);
            }}
          >
            {isRestoring ? 'Restoring…' : 'Restore'}
          </OwnPressButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
