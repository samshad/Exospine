/** What the window of "Make it a tax payment" (#706) shows. */
import { type Entry, NO_TAX_CHIP, type TaxFilingId } from '@/domain';
import type { DiscardDialog } from '@/shared/hooks/use-discard-blocker';
import type { KeptState } from '@/shared/lib/kept-state';

export const MAKE_TAX_PAYMENT_TEXT = 'Make it a tax payment';
export const PERIOD_LABEL = 'Tax period';
/** Also Duplicate's: both work on the saved Entry only. */
export const DISCARD_TITLE = 'Discard changes?';
export const CHOOSE_PERIOD_TEXT = 'Choose a tax period';
export const NO_LONGER_EXPENSE_TEXT =
  'It will no longer count as an expense. Its category and budget link are removed.';
export const NO_PERIOD_TEXT =
  'No filed tax period has tax to pay. Mark the period as filed on the Tax page first.';
export const HAS_TAX_TEXT = `This entry has tax in it. Set its tax to "${NO_TAX_CHIP}" and save it, then make it a tax payment.`;
export const DISCARD_MESSAGE =
  'The tax payment is made from the saved entry. Your unsaved changes in this entry will be discarded.';
export const MADE_TEXT = 'Changed to a tax payment';
export const FAILED_TEXT = "Couldn't change it to a tax payment. Nothing was changed.";
export const CHANGED_TEXT = "Couldn't change it to a tax payment. The entry changed since.";
export const leftText = (amount: string) => `${amount} left`;

export interface PeriodChoice {
  readonly id: TaxFilingId;
  readonly name: string;
  readonly bookName: string;
  /** What was paid, and what is left of a currency with nothing paid. */
  readonly lines: readonly string[];
}

export interface TaxConvertWindow {
  readonly amountText: string;
  readonly dateText: string;
  /** Set: the window has only this sentence and Close. */
  readonly onlyText: string | null;
  readonly periods: readonly PeriodChoice[];
  readonly picked: TaxFilingId | null;
  readonly error: string | null;
  readonly pick: (id: TaxFilingId) => void;
  /** What the shared editor dialog takes. */
  readonly editor: {
    readonly status: 'ready';
    readonly saving: boolean;
    readonly save: () => void;
    readonly cancel: () => void;
    readonly discard: DiscardDialog;
    readonly keptSave: KeptState;
  };
  /** Puts the focus back on the button that opened the window. */
  readonly returnFocus: () => void;
}

export interface TaxConvert {
  /** Null: the button is not offered. */
  readonly button: {
    readonly dirty: boolean;
    readonly open: (from: HTMLElement) => void;
  } | null;
  /** Null: the window is closed. */
  readonly window: TaxConvertWindow | null;
  /** The saved row as the editor shows it: while it saves, as it was pressed. */
  readonly row: Entry | null;
}
