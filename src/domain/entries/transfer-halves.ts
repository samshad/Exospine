import type { Account } from '../accounts/account';
import { isOnClosedAccount } from '../accounts/account-guards';
import type { Entry } from './entry';
import type { TransferLock } from './entry-kind-rules';

/** The other half of a saved Transfer: the Entry of its group going the other way, or null when missing. */
export function otherHalf(half: Entry, group: readonly Entry[]): Entry | null {
  return group.find((entry) => entry.id !== half.id && entry.direction !== half.direction) ?? null;
}

/** The From (outflow) and To (inflow) halves among those at hand; either may be missing. */
export function transferEnds(halves: readonly Entry[]): {
  readonly from: Entry | undefined;
  readonly to: Entry | undefined;
} {
  return {
    from: halves.find((half) => half.direction === 'outflow'),
    to: halves.find((half) => half.direction === 'inflow'),
  };
}

/** A Transfer's two halves, From (the outflow) first. */
export function fromFirst(half: Entry, pair: Entry): readonly [Entry, Entry] {
  return half.direction === 'outflow' ? [half, pair] : [pair, half];
}

type TransferSide = Pick<Entry, 'direction' | 'amount' | 'currency' | 'accountId'>;

/**
 * Whether two halves make a right Transfer: one out and one in, the same amount and currency, two
 * Accounts. `db/worker/ledger-check.ts` asks the same in SQL and refuses a write that breaks it.
 */
export function isRightTransfer(half: TransferSide, pair: TransferSide): boolean {
  return (
    half.direction !== pair.direction &&
    half.amount === pair.amount &&
    half.currency === pair.currency &&
    half.accountId !== null &&
    pair.accountId !== null &&
    half.accountId !== pair.accountId
  );
}

/** Whether one side of a Transfer stops the pair being edited: a half is missing, or on a Closed Account. A missing Account is not closed (spec #231 B2). */
export function transferLock(
  half: Entry,
  pair: Entry | null,
  accounts: readonly Account[],
): TransferLock {
  if (pair === null) return 'missing-half';
  return isOnClosedAccount(half, accounts) || isOnClosedAccount(pair, accounts)
    ? 'closed-half'
    : 'none';
}
