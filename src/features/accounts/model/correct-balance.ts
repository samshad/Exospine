import {
  type Account,
  type AccountType,
  amountMessage,
  type CivilDate,
  type CorrectionPlan,
  type CurrencyInfo,
  FUTURE_BALANCE_TEXT,
  isCorrectionDateRefused,
  type NumberMarks,
  planBalanceCorrection,
  startsNegative,
} from '@/domain';
import { CORRECTION_FAILED_TEXT } from '@/shared/lib/correction-text';

import { COUNTED_EMPTY_TEXT } from './account-messages';
import { readSignedAmount } from './signed-amount';

export interface CorrectionForm {
  readonly text: string;
  /** null until the user touches the switch: it then follows the balance on the date. */
  readonly negative: boolean | null;
  readonly title: string;
  readonly date: CivilDate;
}

export interface CorrectionErrors {
  counted?: string;
  date?: string;
}

export type CorrectionCheck =
  | { readonly ok: true; readonly plan: CorrectionPlan }
  | { readonly ok: false; readonly errors: CorrectionErrors };

/**
 * The switch as shown: a hand-set value wins, then the sign of the balance, and at 0 the side
 * a starting balance of this Account type has.
 */
export function correctionNegative(
  form: Pick<CorrectionForm, 'negative'>,
  balanceOnDate: number,
  accountType: AccountType,
): boolean {
  if (form.negative !== null) return form.negative;
  return balanceOnDate === 0 ? startsNegative(accountType) : balanceOnDate < 0;
}

/** The counted balance in Minor Units with its sign, or the message for what was typed. */
function readCounted(
  form: CorrectionForm,
  info: CurrencyInfo,
  balanceOnDate: number,
  accountType: AccountType,
  marks?: NumberMarks,
) {
  return readSignedAmount(
    form.text,
    info,
    correctionNegative(form, balanceOnDate, accountType),
    COUNTED_EMPTY_TEXT,
    marks,
  );
}

/** What the correction would add or remove; null while the typed count can't be read. */
export function correctionDifference(
  form: CorrectionForm,
  info: CurrencyInfo,
  balanceOnDate: number,
  accountType: AccountType,
  marks?: NumberMarks,
): number | null {
  const read = readCounted(form, info, balanceOnDate, accountType, marks);
  return read.ok ? read.amount - balanceOnDate : null;
}

/** Reads the form and plans the correction (ADR 0014: measured on its own date). */
export function checkCorrection(input: {
  form: CorrectionForm;
  account: Account;
  info: CurrencyInfo;
  balanceOnDate: number;
  today: CivilDate;
  marks?: NumberMarks;
}): CorrectionCheck {
  const { form, account, info, balanceOnDate, today, marks } = input;
  if (isCorrectionDateRefused(form.date, today, null)) {
    return { ok: false, errors: { date: FUTURE_BALANCE_TEXT } };
  }
  const read = readCounted(form, info, balanceOnDate, account.type, marks);
  if (!read.ok) return { ok: false, errors: { counted: read.message } };
  const plan = planBalanceCorrection({
    account,
    balanceOnDate,
    counted: read.amount,
    date: form.date,
    today,
  });
  if (plan.ok) return { ok: true, plan: plan.value };
  switch (plan.error) {
    case 'future-date':
      return { ok: false, errors: { date: FUTURE_BALANCE_TEXT } };
    case 'too-large':
      return { ok: false, errors: { counted: amountMessage('too-large', info, marks) } };
    case 'account-closed':
      return { ok: false, errors: { counted: CORRECTION_FAILED_TEXT } };
  }
}
