import {
  accountNameKey,
  type Account,
  type AccountType,
  type BookId,
  type CivilDate,
  findDuplicateAccount,
  parseAccountId,
  parseCurrencyCode,
  validateAccount,
} from '@/domain';

import { type AccountField, problemMessage } from './account-messages';

export interface AccountForm {
  readonly name: string;
  readonly type: AccountType;
  readonly last4: string;
  readonly currency: string;
  readonly defaultBookId: BookId | null;
  readonly colour: number | null;
  /** Adding only: the typed current balance, its sign and its date. */
  readonly balanceText: string;
  /** null until the user touches the switch: it then follows the type. */
  readonly negative: boolean | null;
  readonly asOf: CivilDate;
}

export type AccountErrors = Partial<Record<AccountField, string>>;

export function initialNewForm(mainCurrency: string | null, today: CivilDate): AccountForm {
  return {
    name: '',
    type: 'other',
    last4: '',
    currency: mainCurrency ?? '',
    defaultBookId: null,
    colour: null,
    balanceText: '',
    negative: null,
    asOf: today,
  };
}

export function formFromAccount(account: Account, today: CivilDate): AccountForm {
  return {
    name: account.name,
    type: account.type,
    last4: account.last4 ?? '',
    currency: account.currency,
    defaultBookId: account.defaultBookId,
    colour: account.colour,
    balanceText: '',
    negative: null,
    asOf: today,
  };
}

export function isFormDirty(form: AccountForm, initial: AccountForm): boolean {
  return (
    form.name !== initial.name ||
    form.type !== initial.type ||
    form.last4 !== initial.last4 ||
    form.currency !== initial.currency ||
    form.defaultBookId !== initial.defaultBookId ||
    form.colour !== initial.colour ||
    form.balanceText !== initial.balanceText ||
    form.negative !== initial.negative ||
    form.asOf !== initial.asOf
  );
}

export interface BuildContext {
  readonly accounts: readonly Account[];
  readonly stored: Account | null;
  readonly newId: string;
}

export type BuiltAccount =
  { ok: true; account: Account; duplicate: Account | null } | { ok: false; errors: AccountErrors };

/** Validates the form and builds the Account; a stored Account keeps its order and flags. */
export function buildAccount(form: AccountForm, context: BuildContext): BuiltAccount {
  const draft = validateAccount({
    name: form.name,
    type: form.type,
    last4: form.last4,
    currency: form.currency,
    colour: form.colour,
    defaultBookId: form.defaultBookId,
  });
  if (!draft.ok) {
    const errors: AccountErrors = {};
    for (const problem of draft.error) {
      const message = problemMessage(problem);
      if (message && errors[message.field] === undefined) errors[message.field] = message.text;
    }
    return { ok: false, errors };
  }
  const currency = parseCurrencyCode(draft.value.currency);
  const id = parseAccountId(context.stored?.id ?? context.newId);
  if (!currency.ok || !id.ok) return { ok: false, errors: {} };
  const { stored } = context;
  const account: Account = {
    id: id.value,
    name: draft.value.name,
    type: draft.value.type,
    last4: draft.value.last4,
    currency: currency.value,
    defaultBookId: draft.value.defaultBookId,
    colour: draft.value.colour,
    sortOrder: stored?.sortOrder ?? 0,
    isDefault: stored?.isDefault ?? false,
    isClosed: stored?.isClosed ?? false,
  };
  // Editing asks only when the name or currency changed; adding always checks.
  const changed =
    stored === null
      ? true
      : accountNameKey(stored.name) !== accountNameKey(account.name) ||
        stored.currency !== account.currency;
  const duplicate = changed
    ? findDuplicateAccount(account, context.accounts, stored?.id ?? null)
    : null;
  return { ok: true, account, duplicate };
}
