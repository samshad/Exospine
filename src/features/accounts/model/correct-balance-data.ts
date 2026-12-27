import type { CivilDate, CurrencyCode, TotalAmount } from '@/domain';

import type { CorrectionErrors, CorrectionForm } from './correct-balance';

/** What the Correct balance View draws and calls; the hook fills it in. */
export interface CorrectBalanceData {
  readonly accountName: string;
  readonly currency: CurrencyCode;
  readonly form: CorrectionForm;
  readonly today: CivilDate;
  /** "Balance now" for today, otherwise "Balance on [date]". */
  readonly balanceLabel: string;
  /** Null while the balance on the chosen date loads. */
  readonly balanceOnDate: TotalAmount | null;
  readonly negative: boolean;
  /** Null while the count can't be read. */
  readonly difference: number | null;
  readonly errors: CorrectionErrors;
  /** The error line under the form; null when the last save worked or hasn't run. */
  readonly saveError: string | null;
  readonly canSave: boolean;
  /** Why the button is off while a change waits; null when nothing is said about it. */
  readonly waiting: 'saving' | 'retrying' | null;
  readonly unsavedCount: number;
  readonly change: (patch: Partial<CorrectionForm>) => void;
  readonly submit: () => void;
  readonly cancel: () => void;
}
