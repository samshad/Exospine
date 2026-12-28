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
import { DownloadIcon } from 'lucide-react';
import { useState } from 'react';

import { CREATING_BACKUP_TEXT, DOWNLOAD_BACKUP_TEXT } from './backup-download-texts';

export interface ClearDeviceDialogProps {
  readonly open: boolean;
  readonly isPending: boolean;
  readonly isExportingBackup: boolean;
  readonly onDownloadBackup: () => void;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConfirm: () => void;
}

/** Confirmation dialog for Clear This Device requiring typed `CLEAR`. */
export function ClearDeviceDialog({
  open,
  isPending,
  isExportingBackup,
  onDownloadBackup,
  onOpenChange,
  onConfirm,
}: ClearDeviceDialogProps) {
  const [confirmText, setConfirmText] = useState('');
  // Off while a Backup is made, so the clear can't overtake the file.
  const canConfirm = confirmText === 'CLEAR' && !isPending && !isExportingBackup;

  const handleOpenChange = (nextOpen: boolean) => {
    // A close while the clear runs does nothing: the typed word is kept in case it fails.
    if (isPending) return;
    if (!nextOpen) setConfirmText('');
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={!isPending}>
        <DialogHeader>
          <DialogTitle>Clear this device?</DialogTitle>
          <DialogDescription>
            This removes all local data from this browser. Download a Backup first if you want a
            copy. Type CLEAR to confirm.
          </DialogDescription>
        </DialogHeader>
        <OwnPressButton
          variant="outline"
          disabled={isExportingBackup || isPending}
          onClick={onDownloadBackup}
          className="min-h-11 w-full sm:w-auto sm:self-start"
        >
          <DownloadIcon aria-hidden="true" />
          {isExportingBackup ? CREATING_BACKUP_TEXT : DOWNLOAD_BACKUP_TEXT}
        </OwnPressButton>
        <div className="flex flex-col gap-2">
          <label htmlFor="clear-device-confirm" className="text-sm font-medium">
            Type CLEAR to confirm
          </label>
          <Input
            id="clear-device-confirm"
            value={confirmText}
            onChange={(event) => {
              setConfirmText(event.target.value);
            }}
            placeholder="CLEAR"
            autoComplete="off"
            disabled={isPending}
            autoFocus
          />
        </div>
        <DialogFooter className="flex-col sm:flex-row">
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => {
              handleOpenChange(false);
            }}
            className="w-full sm:w-auto"
          >
            Cancel
          </Button>
          <OwnPressButton
            variant="destructive"
            disabled={!canConfirm}
            onClick={onConfirm}
            className="w-full sm:w-auto"
          >
            {isPending ? 'Clearing…' : 'Clear This Device'}
          </OwnPressButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
