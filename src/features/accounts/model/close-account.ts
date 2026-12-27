import {
  type Account,
  type AccountId,
  type AccountType,
  type CloseChoice,
  type ClosePlanItem,
  type CivilDate,
  countedLabel,
  type Entry,
  formatCivilDate,
  isTooLarge,
  type TotalAmount,
} from '@/domain';

import type { ClosePlanItemData } from './close-account-data';

/** 03 §2.4.3 Close dialog: the sentence after the balance while Entries are waiting. */
const UPCOMING_TEXT = 'It has upcoming entries. Move each to another account, or stop it.';

export function closeTitle(name: string): string {
  return `Close "${name}"?`;
}

/** 03 §2.4.3: step 1 with the balance filled in; with waiting Entries the Close dialog text. */
export function closeText(balanceText: string, upcoming = false): string {
  const middle = upcoming ? ` ${UPCOMING_TEXT}` : '';
  return `Balance: ${balanceText}.${middle} A closed account takes no new entries; its past entries stay as read-only history. You can undo this for a few seconds.`;
}

/**
 * The extra line (issue #17) when the balance is not zero: money left in the Account, or (below
 * zero, ADR 0015) money owed, said without the minus sign.
 */
export function closeWarning(
  balance: TotalAmount,
  type: AccountType,
  amountText: (value: TotalAmount) => string,
): string | null {
  if (balance === 0) return null;
  if (isTooLarge(balance) || balance > 0) {
    return `Balance is ${amountText(balance)}. If that money is gone, correct the balance to zero first \u2014 you can't after closing.`;
  }
  const below = amountText(Math.abs(balance));
  return type === 'credit-card'
    ? `You still owe ${below} on this account. Keep it open until it is paid off; you can't record payments after closing.`
    : `This account is ${below} below zero. If you owe it, keep the account open until it is paid off; if not, correct the balance first. You can't do either after closing.`;
}

/** `rebooked`: the upcoming entries that changed Book; `bookName` is null for more than one Book. */
export function closedToast(
  name: string,
  rebooked: { readonly count: number; readonly bookName: string | null } | null = null,
): string {
  const closed = `Closed ${name}.`;
  if (rebooked === null) return closed;
  const { count, bookName } = rebooked;
  const rows = countedLabel(count, { singular: 'upcoming entry', plural: 'upcoming entries' });
  if (bookName === null) return `${closed} ${rows} changed Book.`;
  return `${closed} ${rows} ${count === 1 ? 'is' : 'are'} now in ${bookName}.`;
}

export function closeFailedToast(name: string): string {
  return `Couldn't close ${name}. Nothing was changed.`;
}

export function undoFailedToast(name: string): string {
  return `Couldn't undo. ${name} stays closed.`;
}

/**
 * Non-spec: the Account opened, but `installments` stopped rows no longer fit their Loan (ADR 0019)
 * and `transfers` have two sides that do not match (ADR 0021).
 */
export function undoStayedToast(name: string, installments: number, transfers = 0): string {
  const rows = countedLabel(installments, { singular: 'installment', plural: 'installments' });
  const pairs = countedLabel(transfers, { singular: 'transfer', plural: 'transfers' });
  const open = `${name} is open again.`;
  const whose = installments + transfers === 1 ? 'its' : 'their';
  if (transfers === 0) {
    return `${open} ${rows} stayed in Recently Deleted because ${whose} loan has changed.`;
  }
  if (installments === 0) {
    return `${open} ${pairs} stayed in Recently Deleted because ${whose} two sides do not match.`;
  }
  return `${open} ${rows} and ${pairs} stayed in Recently Deleted because they no longer fit.`;
}

/** Non-spec: the Undo was sent, but what it did could not be read. */
export function undoUncheckedToast(name: string): string {
  return `Couldn't check the undo. Look at ${name} and at Recently Deleted.`;
}

export function defaultStaysOpenText(name: string): string {
  return `${name} is your built-in account and must stay open.`;
}

export const UNTITLED_TEXT = 'Untitled';
export const STOP_TEXT = 'Stop';
const STOP_VALUE = 'stop';

export function moveOptionText(name: string): string {
  return `Move to ${name}`;
}

export function dueText(amountText: string, dueOn: CivilDate | null): string {
  return dueOn === null ? amountText : `${amountText}, due ${formatCivilDate(dueOn)}`;
}

/** The choice to keep for an item: the user's pick while it is still offered, else the default. */
export function chosenFor(
  item: ClosePlanItem,
  picks: ReadonlyMap<string, CloseChoice>,
): ClosePlanItem {
  const pick = item.rows.map((row) => picks.get(row.id)).find((p) => p !== undefined);
  if (pick === undefined) return item;
  if (pick.kind === 'move' && !item.targets.some((t) => t.id === pick.accountId)) return item;
  return { ...item, choice: pick };
}

/** The row on the closing Account shows its own amount; a Transfer's halves agree anyway. */
export function ownRow(item: ClosePlanItem, from: AccountId): Entry | null {
  return item.rows.find((row) => row.accountId === from) ?? item.rows[0] ?? null;
}

export function planItemData(
  item: ClosePlanItem,
  account: Account,
  amountText: (row: Entry) => string,
  choose: (value: string) => void,
): ClosePlanItemData | null {
  const row = ownRow(item, account.id);
  if (row === null) return null;
  return {
    key: row.id,
    title: row.title === '' ? UNTITLED_TEXT : row.title,
    detail: dueText(amountText(row), row.dueOn),
    value: item.choice.kind === 'move' ? item.choice.accountId : STOP_VALUE,
    options: [
      ...item.targets.map((t) => ({ value: t.id, label: moveOptionText(t.name) })),
      { value: STOP_VALUE, label: STOP_TEXT },
    ],
    choose,
  };
}

export function choiceOf(value: string, item: ClosePlanItem): CloseChoice {
  const target = item.targets.find((t) => t.id === value);
  return target === undefined ? { kind: 'stop' } : { kind: 'move', accountId: target.id };
}
