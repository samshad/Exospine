import { DeleteAction, EditorDialog } from '@/components/domain';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ARCHIVE_TEXT, RESTORE_ARCHIVED_TEXT } from '@/shared/lib/manage-row-texts';
import { useRef } from 'react';
import { Link } from 'react-router';

import type { BudgetEditorData } from '../model/budget-editor-data';
import { sideSwitchText, sideSwitchTitle } from '../model/budget-scope';
import { limitsButtonText } from '../model/budget-text';
import { BudgetAccountsField } from './BudgetAccountsField';
import { BudgetBasicsFields } from './BudgetBasicsFields';
import { BudgetCountSwitches } from './BudgetCountSwitches';
import { BudgetMoreOptions } from './BudgetMoreOptions';
import { BudgetSchedulePicker } from './BudgetSchedulePicker';
import { BudgetScopeFields } from './BudgetScopeFields';

/** The "New budget" or "Edit budget" dialog. */
export function BudgetEditorView({ data }: { data: BudgetEditorData }) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <EditorDialog
      title={data.title}
      loadFailed={data.loadFailed ? 'Could not open the budget. Try again.' : null}
      closeLabel="Close"
      editor={data}
      saveBlocked={data.invalid}
      formRef={formRef}
      fallbackFocus="#budget-name"
      discardMessage="You have unsaved changes in this budget."
      footerStart={
        data.remove.visible ? (
          <DeleteAction variant="ghost" disabled={data.saving} onDelete={data.remove.run} />
        ) : undefined
      }
    >
      {data.status === 'ready' && (
        <div className="flex flex-col gap-4">
          {data.errors.schedule !== undefined && (
            <p role="status" className="text-sm text-destructive">
              {data.errors.schedule}
            </p>
          )}
          <BudgetBasicsFields data={data} />
          <BudgetSchedulePicker data={data} />
          <BudgetScopeFields data={data} />
          <BudgetAccountsField data={data} />
          <BudgetCountSwitches data={data} />
          <BudgetMoreOptions data={data} />
          {data.limitsLink !== null && (
            <Button asChild type="button" variant="outline">
              <Link to={data.limitsLink.to}>{limitsButtonText(data.limitsLink.count)}</Link>
            </Button>
          )}
          {data.archive.visible && (
            <Button
              type="button"
              variant="outline"
              disabled={data.saving}
              onClick={data.archive.run}
            >
              {data.archive.archived ? RESTORE_ARCHIVED_TEXT : ARCHIVE_TEXT}
            </Button>
          )}
        </div>
      )}
      {data.sideSwitch !== null && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) data.sideSwitch?.keepEditing();
          }}
        >
          <DialogContent
            // There is no trigger to return to, so Radix would drop focus on the page.
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              formRef.current
                ?.querySelector<HTMLElement>(
                  '[role="radiogroup"][aria-label="Side"] [tabindex="0"]',
                )
                ?.focus();
            }}
          >
            <DialogHeader>
              <DialogTitle>{sideSwitchTitle(data.sideSwitch.to)}</DialogTitle>
              <DialogDescription>{sideSwitchText(data.sideSwitch.limits)}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={data.sideSwitch.keepEditing}>
                Keep editing
              </Button>
              <Button type="button" onClick={data.sideSwitch.confirm}>
                Switch
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </EditorDialog>
  );
}
