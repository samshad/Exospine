import { DateField, EditorDialog, NoteField } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { type CivilDate, formatDateRange } from '@/domain';
import { SAVE_CHANGES_TEXT } from '@/shared/lib/common-texts';
import type { ComponentProps, RefObject } from 'react';

import {
  ALREADY_MARKED_TEXT,
  FILING_DATE_LABEL,
  FILING_NOTE_LABEL,
  EDIT_FILING_TEXT,
  editFilingTitle,
  MARK_FILED_LABEL,
  markFiledText,
} from '../model/filing-texts';

export interface FilingDialogData {
  readonly today: CivilDate;
  readonly filedOn: CivilDate;
  readonly note: string;
  readonly dateError: string | null;
  readonly alreadyFiled: boolean;
  readonly formRef: RefObject<HTMLFormElement | null>;
  readonly editor: ComponentProps<typeof EditorDialog>['editor'];
  readonly changeDate: (date: CivilDate) => void;
  readonly changeNote: (note: string) => void;
  readonly keepToday: boolean;
  readonly changeKeepToday: (keep: boolean) => void;
}

/** What the dialog says about the figures: what will be kept, or the offer to keep today's. */
export interface FilingFigureTexts {
  readonly lines: readonly string[];
  /** The tick box's words; null when there is nothing to offer. */
  readonly offer: string | null;
}

interface FilingDialogProps {
  mode: 'new' | 'edit';
  periodStart: CivilDate;
  periodEnd: CivilDate;
  /** Null: no line. */
  covers: string | null;
  /** Which of several filings this is; null: no line. */
  which: string | null;
  data: FilingDialogData;
  figures: FilingFigureTexts;
  /** The way from "already marked as filed" to the filing on record. */
  onEditSame: () => void;
  onCloseAutoFocus: ComponentProps<typeof EditorDialog>['onCloseAutoFocus'];
}

/** "Mark <name> as Filed" or "Edit Filing (<name>)": the filing date and an optional note. */
export function FilingDialog({
  mode,
  periodStart,
  periodEnd,
  covers,
  which,
  data,
  figures,
  onEditSame,
  onCloseAutoFocus,
}: FilingDialogProps) {
  return (
    <EditorDialog
      title={(mode === 'new' ? markFiledText : editFilingTitle)({ periodStart, periodEnd })}
      loadFailed={null}
      closeLabel="Close"
      editor={data.editor}
      submitLabel={mode === 'new' ? MARK_FILED_LABEL : SAVE_CHANGES_TEXT}
      formRef={data.formRef}
      fallbackFocus='input[type="date"]'
      pressGuard
      closeOnOutsidePress={false}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <p>{formatDateRange(periodStart, periodEnd)}</p>
      {which !== null && <p>{which}</p>}
      {covers !== null && <p className="min-w-0 wrap-anywhere">{covers}</p>}
      <DateField
        label={FILING_DATE_LABEL}
        value={data.filedOn}
        today={data.today}
        error={data.dateError}
        onChange={data.changeDate}
      />
      {figures.lines.map((line) => (
        <p key={line} className="min-w-0 wrap-anywhere">
          {line}
        </p>
      ))}
      {figures.offer !== null && (
        <label className="flex min-h-11 min-w-0 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-5 shrink-0 accent-primary"
            checked={data.keepToday}
            onChange={(event) => {
              data.changeKeepToday(event.target.checked);
            }}
          />
          <span className="min-w-0 wrap-anywhere">{figures.offer}</span>
        </label>
      )}
      <div className="space-y-1.5">
        <NoteField
          id="filing-note"
          label={FILING_NOTE_LABEL}
          placeholder={null}
          value={data.note}
          onChange={data.changeNote}
        />
      </div>
      {data.alreadyFiled && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            {ALREADY_MARKED_TEXT}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={onEditSame}>
            {EDIT_FILING_TEXT}
          </Button>
        </div>
      )}
    </EditorDialog>
  );
}
