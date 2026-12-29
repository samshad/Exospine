import {
  type AccountId,
  type CivilDate,
  type CurrencyCode,
  type CurrencyInfo,
  type Entry,
  type EquivalentDraft,
  err,
  formatAmount,
  type NumberMarks,
  ok,
  parseEquivalent,
  type Result,
  type TaxSettlementProblem,
  type UtcMillis,
  validateTaxSettlement,
} from '@/domain';

import type { EntryEditorData } from './entry-editor-data';
import type { FormErrors } from './entry-form';
import { equivalentMessage, problemErrors, problemMessage, readFormAmount } from './entry-messages';
import { equivalentSection } from './sections/equivalent';
import type { SectionStartContext } from './sections/section-model';

/** The Entry fields' errors, and the Equivalent's, which a section holds in the Standard editor. */
export type SettlementErrors = FormErrors & { equivalent?: string };

/** What a person may change on a stored tax payment or refund (#706). */
export interface SettlementForm {
  accountId: AccountId | null;
  amountText: string;
  occurredOn: CivilDate;
  /** Whole seconds since midnight; null when no time is set. */
  timeOfDay: number | null;
  title: string;
  note: string;
  /** What it was worth in another currency; shown only when the stored row holds one. */
  equivalent: EquivalentDraft;
}

export function settlementForm(
  entry: Entry,
  currency: CurrencyInfo,
  marks: NumberMarks,
  currencyByCode: SectionStartContext['currencyByCode'],
): SettlementForm {
  return {
    equivalent: equivalentSection.start(entry, {
      currencyByCode,
      marks,
      today: entry.occurredOn,
      isCopy: false,
    }),
    accountId: entry.accountId,
    amountText: formatAmount(entry.amount, currency, marks),
    occurredOn: entry.occurredOn,
    timeOfDay: entry.timeOfDay,
    title: entry.title,
    note: entry.note,
  };
}

/** Why a payment was not saved, under the field it belongs to. Never the write's own message. */
export const settlementErrors = (problems: readonly TaxSettlementProblem[]): FormErrors =>
  problemErrors(
    problems,
    // The other problems are of fields this editor does not have, so they read as general.
    (problem) => problemMessage(problem as Parameters<typeof problemMessage>[0]),
    {},
  );

/** The stored row with the form laid on: kind, side, Book and filed period stay as stored. */
export function settlementRow(
  form: SettlementForm,
  stored: Entry,
  ctx: Pick<Parameters<typeof validateTaxSettlement>[1], 'accounts' | 'books'> & {
    currency: CurrencyInfo;
    marks: NumberMarks;
    now: UtcMillis;
    currencyByCode: SectionStartContext['currencyByCode'];
  },
): Result<Entry, SettlementErrors> {
  const amount = readFormAmount(form.amountText, ctx.currency, ctx.marks);
  if (!amount.ok) return err({ amount: amount.error });
  if (form.accountId === null) return err(settlementErrors(['account-missing']));
  const byCode = (code: CurrencyCode) => ctx.currencyByCode(code) ?? ctx.currency;
  const equivalent = parseEquivalent(form.equivalent, ctx.currency.code, byCode, ctx.marks);
  if (!equivalent.ok) {
    const code = form.equivalent.currency;
    const chosen = code === null ? null : byCode(code);
    return err({ equivalent: equivalentMessage(equivalent.error, chosen, ctx.marks) });
  }
  const entry: Entry = {
    ...stored,
    equivalentAmount: equivalent.value?.amount ?? null,
    equivalentCurrency: equivalent.value?.currency ?? null,
    accountId: form.accountId,
    amount: amount.value,
    occurredOn: form.occurredOn,
    timeOfDay: form.timeOfDay,
    title: form.title.trim(),
    note: form.note,
    updatedAt: ctx.now,
  };
  const checked = validateTaxSettlement(entry, {
    accounts: ctx.accounts,
    books: ctx.books,
    stored,
  });
  return checked.ok ? ok(entry) : err(settlementErrors(checked.error));
}

type Shared = Pick<
  EntryEditorData,
  | 'loadFailed'
  | 'view'
  | 'accounts'
  | 'today'
  | 'saving'
  | 'writing'
  | 'kept'
  | 'save'
  | 'delete'
  | 'cancel'
  | 'discard'
  | 'editTime'
  | 'restoreOriginalDate'
>;

/** Everything the tax payment editor shows, ready for the View. */
export interface TaxSettlementEditorData extends Shared {
  ready: boolean;
  /** Null when this app does not know the stored currency. */
  form: SettlementForm | null;
  currency: CurrencyInfo | null;
  errors: SettlementErrors;
  focusRequest: { field: 'amount' | 'date' | 'account' | 'equivalent'; tick: number } | null;
  /** What the Equivalent field offers; null when the stored row holds none, so none is shown. */
  equivalent: { choices: readonly CurrencyInfo[]; mainCurrency: CurrencyCode } | null;
  change: (patch: Partial<SettlementForm>) => void;
}
