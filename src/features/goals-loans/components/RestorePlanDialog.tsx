import { DateField } from '@/components/domain';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import {
  RESTORE_PLAN_TITLE,
  RESTORE_WITH_PLAN_TEXT,
  RESTORE_WITHOUT_PLAN_TEXT,
  type RestoreDialogData,
} from '../model/loan-archive-form';
import { FIRST_DUE_LABEL } from '../model/loan-messages';

/**
 * "Turn the plan back on?" (03 §2.5.11, story 92): the first due date and three buttons. The
 * footer of 3 stacks full width when narrow (the dialog footer is a column below `sm`).
 */
export function RestorePlanDialog({ data }: { data: RestoreDialogData }) {
  if (!data.open) return null;
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !data.busy) data.onClose();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="min-w-0 break-words">{RESTORE_PLAN_TITLE}</DialogTitle>
          <p className="min-w-0 text-sm font-medium break-words">{data.name}</p>
          <DialogDescription className="min-w-0 break-words">{data.message}</DialogDescription>
        </DialogHeader>
        <DateField
          label={FIRST_DUE_LABEL}
          value={data.firstOn}
          today={data.today}
          onChange={data.onFirstOn}
          error={data.firstOnError}
        />
        <DialogFooter className="sm:flex-wrap">
          <Button type="button" variant="outline" disabled={data.busy} onClick={data.onClose}>
            Cancel
          </Button>
          <Button type="button" variant="outline" disabled={data.busy} onClick={data.onWithoutPlan}>
            {RESTORE_WITHOUT_PLAN_TEXT}
          </Button>
          <Button
            type="button"
            disabled={data.busy || data.firstOnError !== null}
            onClick={data.onWithPlan}
          >
            {RESTORE_WITH_PLAN_TEXT}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
