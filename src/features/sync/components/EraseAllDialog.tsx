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
import { useId } from 'react';

import type { EraseAllState } from '../model/erase-all-state';
import {
  ERASE_ALL_ATTACHMENTS_STAY_TEXT,
  ERASE_ALL_BACKUP_TEXT,
  ERASE_ALL_HINT,
  ERASE_ALL_TEXT,
} from '../model/erase-all-texts';

/** The Erase All Data box: it needs ERASE typed, and says what goes and what stays. */
export function EraseAllDialog({ box }: { readonly box: EraseAllState }) {
  const inputId = useId();
  const { isErasing, isExportingBackup, unfinished, blocked, fault, typed } = box;

  return (
    <Dialog open={box.open} onOpenChange={box.onOpenChange}>
      <DialogContent showCloseButton={!isErasing}>
        <DialogHeader>
          <DialogTitle>{ERASE_ALL_TEXT}</DialogTitle>
          <DialogDescription className="break-words">{ERASE_ALL_HINT}</DialogDescription>
        </DialogHeader>
        {unfinished === null ? (
          <>
            <div className="flex flex-col gap-2 text-sm break-words">
              <p>
                Your data in Google Drive, Safety Backups included, is deleted. The data on this
                device is deleted too, and you are signed out.
              </p>
              <p>
                Your other devices keep their data and stop syncing until you choose what to do
                there.
              </p>
              <p>{ERASE_ALL_ATTACHMENTS_STAY_TEXT}</p>
            </div>
            {/* Not off with `blocked`: the download needs only this device. */}
            <OwnPressButton
              variant="outline"
              disabled={isExportingBackup || isErasing}
              onClick={box.onDownloadBackup}
              className="min-h-11 w-full sm:w-auto sm:self-start"
            >
              <DownloadIcon aria-hidden="true" />
              {ERASE_ALL_BACKUP_TEXT}
            </OwnPressButton>
            <div className="flex flex-col gap-2">
              <label htmlFor={inputId} className="text-sm font-medium">
                Type ERASE to confirm
              </label>
              <Input
                id={inputId}
                value={typed}
                disabled={isErasing}
                onChange={(event) => {
                  box.onType(event.target.value);
                }}
                placeholder="ERASE"
                autoComplete="off"
                autoFocus
                className="min-h-11"
              />
            </div>
            {blocked !== null && !isErasing && (
              <p role="status" className="text-sm break-words text-muted-foreground">
                {blocked}
              </p>
            )}
            {fault !== null && (
              <p role="alert" className="text-sm break-words text-destructive">
                {fault}
              </p>
            )}
          </>
        ) : (
          <p role="status" className="text-sm break-words">
            {unfinished} What you enter on this device until then is removed too.
          </p>
        )}
        <DialogFooter className="flex-col sm:flex-row">
          <Button
            type="button"
            variant="outline"
            disabled={isErasing}
            onClick={() => {
              box.onOpenChange(false);
            }}
            className="min-h-11 w-full sm:w-auto"
          >
            {unfinished === null ? 'Cancel' : 'Close'}
          </Button>
          {unfinished === null && (
            <OwnPressButton
              variant="destructive"
              // Off while a Backup is made, so the erase can't overtake the file.
              disabled={typed !== 'ERASE' || blocked !== null || isErasing || isExportingBackup}
              onClick={box.onConfirm}
              className="min-h-11 w-full sm:w-auto"
            >
              {isErasing ? 'Erasing…' : ERASE_ALL_TEXT}
            </OwnPressButton>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
