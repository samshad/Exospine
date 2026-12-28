import {
  type Account,
  type AccountType,
  type CivilDate,
  type CurrencyInfo,
  type Entry,
  type EntryId,
  FUTURE_BALANCE_TEXT,
  isCorrectionDateRefused,
  type NumberMarks,
  planBalanceCorrection,
  startsNegative,
  type UtcMillis,
} from '@/domain';

import { buildCorrectionEntry } from './correction-entry';
import { readSignedAmount } from './signed-amount';

export interface BalanceFields {
  readonly currency: string;
  readonly type: AccountType;
  readonly balanceText: string;
  /** null until the user touches the switch: it then follows the type. */
  readonly negative: boolean | null;
  readonly asOf: CivilDate;
}

export interface BalanceErrors {
  balance?: string;
  asOf?: string;
}

/** The switch as shown: a hand-set value wins, otherwise a Credit card starts negative. */
export function isNegative(form: Pick<BalanceFields, 'negative' | 'type'>): boolean {
  return form.negative ?? startsNegative(form.type);
}

/** The signed amount to start from; null when nothing is recorded (empty or zero). */
export type CheckedBalance =
  | { readonly ok: true; readonly counted: number | null }
  | { readonly ok: false; readonly errors: BalanceErrors };

/** Reads the typed balance and its date. A zero or empty balance records nothing. */
export function checkBalance(
  form: BalanceFields,
  info: CurrencyInfo | null,
  today: CivilDate,
  marks?: NumberMarks,
): CheckedBalance {
  if (form.balanceText.trim() === '') return { ok: true, counted: null };
  if (info === null) return { ok: true, counted: null };
  const read = readSignedAmount(form.balanceText, info, isNegative(form), undefined, marks);
  if (!read.ok) return { ok: false, errors: { balance: read.message } };
  if (read.amount === 0) return { ok: true, counted: null };
  if (isCorrectionDateRefused(form.asOf, today, null)) {
    return { ok: false, errors: { asOf: FUTURE_BALANCE_TEXT } };
  }
  return { ok: true, counted: read.amount };
}

/** The starting Balance Correction for a saved Account, or null when there is none. */
export function startingEntry(
  account: Account,
  counted: number | null,
  asOf: CivilDate,
  ids: { id: EntryId; now: UtcMillis; today: CivilDate },
): Entry | null {
  if (counted === null) return null;
  const plan = planBalanceCorrection({
    account,
    balanceOnDate: 0,
    counted,
    date: asOf,
    today: ids.today,
  });
  if (!plan.ok || plan.value.kind !== 'correction') return null;
  return buildCorrectionEntry({
    id: ids.id,
    account,
    plan: plan.value,
    occurredOn: asOf,
    title: '',
    now: ids.now,
  });
}
