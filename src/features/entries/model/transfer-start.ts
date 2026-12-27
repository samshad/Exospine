import {
  type Account,
  type AccountId,
  accountForNewEntry,
  type CivilDate,
  type CurrencyInfo,
  type Entry,
  formatAmount,
  type NumberMarks,
  transferSources,
  transferTargets,
  type TransferDraft,
} from '@/domain';

import type { TransferPrefill } from './entry-start';
import { convertOptions, formFromConvert } from './transfer-convert';
import {
  formFromDraft,
  formFromTransfer,
  initialTransferForm,
  type TransferForm,
} from './transfer-form';

/** What the Transfer form opens with: a copy, a converted Entry, a saved Transfer, or a blank one. */
export function transferStartForm(input: {
  duplicateOf: TransferDraft | undefined;
  convertFrom: Entry | undefined;
  half: Entry | undefined;
  /** The other half of a saved Transfer; null when it is missing. */
  pair: Entry | null;
  /** The opened Transfer's own currency; undefined until known. */
  info: CurrencyInfo | undefined;
  marks: NumberMarks;
  openedOn: CivilDate;
  accounts: readonly Account[];
  primaryId: AccountId | null;
  fromParam: string | undefined;
}): TransferForm {
  const { duplicateOf, convertFrom, half, pair, info, marks } = input;
  if (duplicateOf !== undefined && info) return formFromDraft(duplicateOf, info, marks);
  if (convertFrom !== undefined && info) return formFromConvert(convertFrom, info, marks);
  if (half !== undefined && info) return formFromTransfer(half, pair, info, marks);
  return initialTransferForm({
    today: input.openedOn,
    fromId: accountForNewEntry(input.accounts, input.primaryId, input.fromParam ?? null),
  });
}

/**
 * What the From and To pickers offer. A locked Transfer still names its Closed Accounts; an open
 * one limits each side to the other's currency; a converting Entry keeps its own Account alone.
 */
export function transferPickers(input: {
  convertFrom: Entry | undefined;
  half: Entry | undefined;
  locked: boolean;
  from: Account | undefined;
  to: Account | undefined;
  accounts: readonly Account[];
}): { fromOptions: readonly Account[]; targets: readonly Account[] } {
  const { convertFrom, half, locked, from, to, accounts } = input;
  const openAll = accounts.map((account) => ({ ...account, isClosed: false }));
  const converting = convertFrom === undefined ? null : convertOptions(convertFrom, accounts);
  const fromOptions =
    converting?.sources ??
    (half === undefined
      ? accounts
      : locked || to === undefined
        ? openAll
        : transferSources(to, accounts));
  const targets =
    converting?.targets ?? (from ? (locked ? openAll : transferTargets(from, accounts)) : []);
  return { fromOptions, targets };
}

/** The To Account after From changes: kept while it is still a target of the new From, else cleared. */
export function toAfterFrom(
  fromId: AccountId,
  toId: AccountId | null,
  accounts: readonly Account[],
): AccountId | null {
  const from = accounts.find((account) => account.id === fromId);
  const kept =
    from !== undefined && transferTargets(from, accounts).some((account) => account.id === toId);
  return kept ? toId : null;
}

/**
 * The opening form with a prefill laid on: From stays empty for a Goal link that names none (no
 * Contribution yet), the To Account is kept when From can send to it, and the amount is read in
 * `currencyOf(fromId)` (the form's currency; a Goal link's is the Goal's).
 */
export function withTransferPrefill(
  form: TransferForm,
  prefill: TransferPrefill | undefined,
  accounts: readonly Account[],
  fromGiven: boolean,
  currencyOf: (fromId: AccountId | null) => CurrencyInfo | undefined,
  marks: NumberMarks,
): TransferForm {
  if (prefill === undefined) return form;
  const fromId = prefill.goal === undefined || fromGiven ? form.fromId : null;
  const from = accounts.find((account) => account.id === fromId);
  const to = accounts.find((account) => account.id === prefill.to);
  const info = currencyOf(fromId);
  return {
    ...form,
    fromId,
    ...(from === undefined || to === undefined
      ? {}
      : { toId: toAfterFrom(from.id, to.id, accounts) }),
    ...(prefill.amountMinor === undefined || info === undefined
      ? {}
      : { amountText: formatAmount(prefill.amountMinor, info, marks) }),
  };
}
