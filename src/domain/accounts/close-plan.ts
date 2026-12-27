import type { Entry, EntryId } from '../entries/entry';
import { openAccountsIn } from '../entries/entry-copy';
import { mayHaveSchedule } from '../entries/entry-kind-rules';
import type { Account, AccountId } from './account';

/** What happens to one waiting Entry when its Account closes (02 §4.3.7). */
export type CloseChoice = { kind: 'move'; accountId: AccountId } | { kind: 'stop' };

/** One waiting Entry, or one waiting Transfer with both halves, and where it may go. */
export interface ClosePlanItem {
  rows: readonly Entry[];
  targets: readonly Account[];
  choice: CloseChoice;
}

/** The close's plan as written: moves grouped by target Account, and the Entries to stop. */
export interface AccountClosePlan {
  moves: readonly { ids: readonly EntryId[]; from: AccountId; to: AccountId }[];
  stops: readonly (readonly Entry[])[];
}

/** No waiting Entries: the close writes only the close itself. */
export const EMPTY_CLOSE_PLAN: AccountClosePlan = { moves: [], stops: [] };

/**
 * One item per waiting Entry or Transfer on `account`. A move may go to any other open Account of
 * the same currency, except the Account the other half of a Transfer sits on. The first target
 * is chosen; with none, the item is stopped. A row that may not have a schedule (a Balance
 * Correction, a count of this Account) has no target, so it is only stopped.
 */
export function closePlanItems(
  account: Account,
  waiting: readonly Entry[],
  accounts: readonly Account[],
): ClosePlanItem[] {
  const open = openAccountsIn(account.currency, accounts, account.id);
  const items: ClosePlanItem[] = [];
  const seen = new Set<string>();
  for (const entry of waiting) {
    if (entry.status !== 'scheduled') continue;
    const group = entry.transferGroup;
    if (group !== null && seen.has(group)) continue;
    const rows =
      group === null
        ? [entry]
        : waiting.filter((row) => row.status === 'scheduled' && row.transferGroup === group);
    if (!rows.some((row) => row.accountId === account.id)) continue;
    if (group !== null) seen.add(group);
    const others = rows.flatMap((row) => (row.accountId === account.id ? [] : [row.accountId]));
    const targets = rows.every((row) => mayHaveSchedule(row.kind))
      ? open.filter((target) => !others.includes(target.id))
      : [];
    const first = targets[0];
    items.push({
      rows,
      targets,
      choice: first === undefined ? { kind: 'stop' } : { kind: 'move', accountId: first.id },
    });
  }
  return items;
}

/**
 * The plan the close writes: the half of each moved item that sits on `from` (the closing
 * Account) goes to its chosen Account, one move per target; each stopped item keeps all its rows.
 */
export function planAccountClose(
  items: readonly ClosePlanItem[],
  from: AccountId,
): AccountClosePlan {
  const byTarget = new Map<AccountId, EntryId[]>();
  const stops: (readonly Entry[])[] = [];
  for (const item of items) {
    if (item.choice.kind === 'stop') {
      stops.push(item.rows);
      continue;
    }
    const ids = item.rows.flatMap((row) => (row.accountId === from ? [row.id] : []));
    byTarget.set(item.choice.accountId, [...(byTarget.get(item.choice.accountId) ?? []), ...ids]);
  }
  return {
    moves: [...byTarget].map(([to, ids]) => ({ ids, from, to })),
    stops,
  };
}
