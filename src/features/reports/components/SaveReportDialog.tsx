import { TextField } from '@/components/domain/TextField';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { NAME_MAX_LENGTH } from '@/domain';

import type { SaveReportData } from '../model/custom-report-data';
import { REPORT_NAME_LABEL, REPORT_NAME_PLACEHOLDER } from '../model/custom-report-texts';

/**
 * "Save report": one name field with the period line under it, Cancel and Save (Save waits for a
 * name). While it saves it cannot be closed. The field and line wrap a long name or label, so
 * nothing scrolls sideways at 320 px.
 */
export function SaveReportDialog({ data }: { data: SaveReportData }) {
  const blank = data.name.trim() === '';
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !data.saving) data.onCancel();
      }}
    >
      <DialogContent
        className="max-w-full min-w-0 sm:max-w-lg"
        aria-describedby="saved-report-line"
      >
        <DialogHeader>
          <DialogTitle>{data.title}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="flex min-w-0 flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!data.saving && !blank) data.onSave();
          }}
        >
          <div className="min-w-0 wrap-anywhere">
            <TextField
              id="saved-report-name"
              label={REPORT_NAME_LABEL}
              placeholder={REPORT_NAME_PLACEHOLDER}
              maxLength={NAME_MAX_LENGTH}
              value={data.name}
              error={data.error}
              onChange={data.onName}
            />
            <p id="saved-report-line" className="mt-1.5 text-sm text-muted-foreground">
              {data.line}
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={data.saving} onClick={data.onCancel}>
              Cancel
            </Button>
            <Button type="submit" disabled={data.saving || blank}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
