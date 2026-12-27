import { type CivilDate, countedLabel } from '@/domain';

import { INSTALLMENT_NOUN } from './loan-messages';

/** The Archive and Restore dialogs of a Loan (03 §2.5.11, stories 91, 92; plan §6 and non-spec text 21). */
export const ARCHIVE_LOAN_TITLE = 'Archive loan?';
export const ARCHIVE_LOAN_TEXT = 'Archive loan';
export const RESTORE_PLAN_TITLE = 'Turn the plan back on?';
export const RESTORE_WITHOUT_PLAN_TEXT = 'Restore without plan';
export const RESTORE_WITH_PLAN_TEXT = 'Turn plan back on';

const ARCHIVE_KEEPS_TEXT =
  "Paid history stays intact, and any remaining balance still counts in You owe / You're owed.";

/** What archiving does; the count of removed Installments is told only when there is one to remove. */
export const archiveWarning = (waiting: number): string =>
  waiting === 0
    ? ARCHIVE_KEEPS_TEXT
    : `Archiving removes ${String(waiting)} unpaid upcoming ${waiting === 1 ? INSTALLMENT_NOUN.singular : INSTALLMENT_NOUN.plural}. ${ARCHIVE_KEEPS_TEXT}`;

/** What turning the plan back on does, over the count the Loan remembers. */
export const restoreBody = (count: number): string =>
  `Spread what's left over ${countedLabel(count, INSTALLMENT_NOUN)} starting on the first due date.`;

/** The Archive dialog, as the View shows it. */
export interface ArchiveDialogData {
  readonly open: boolean;
  /** The Loan's name (the dialog's subtitle). */
  readonly name: string;
  readonly message: string;
  readonly busy: boolean;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}

/** The Restore dialog, as the View shows it. */
export interface RestoreDialogData {
  readonly open: boolean;
  readonly name: string;
  readonly message: string;
  readonly busy: boolean;
  readonly today: CivilDate;
  readonly firstOn: CivilDate;
  /** Why the plan cannot start on `firstOn`; turns off only the button that turns the plan on. */
  readonly firstOnError: string | null;
  readonly onFirstOn: (date: CivilDate) => void;
  readonly onWithPlan: () => void;
  readonly onWithoutPlan: () => void;
  readonly onClose: () => void;
}

/** Everything a screen needs to archive or restore one Loan: the button and both dialogs. */
export interface LoanArchiveData {
  /** True for an archived Loan: the button reads "Restore". */
  readonly archived: boolean;
  /** The button shows: always for Restore, for Archive as `loanActionsOffered` says. */
  readonly offered: boolean;
  /** A write is in flight: the buttons wait. */
  readonly busy: boolean;
  /** Does nothing while not offered. Opens the Archive dialog, or restores (a Loan with a remembered plan opens the Restore dialog). */
  readonly toggle: () => void;
  readonly archive: ArchiveDialogData;
  readonly restore: RestoreDialogData;
}
