import {
  type Account,
  type Book,
  type BookId,
  type BulkAction,
  type BulkPlan,
  type BulkWriteSkip,
  copyTargets,
  type CurrencyCode,
  type Entry,
  HOME_BOOK_ID,
  isBookRefused,
  openAccountsIn,
  type Rebooked,
  withSkipLines,
} from '@/domain';
import { BOOK_TEXT } from '@/shared/lib/common-texts';

/** "Move to account · [N] of [M]" / "Move to Book · [N] of [M]": N eligible, M selected (D15). */
export function bulkMoveTitle(
  what: Extract<BulkAction, 'account' | 'book'>,
  eligible: number,
  selected: number,
) {
  return `Move to ${what === 'account' ? 'account' : BOOK_TEXT} · ${String(eligible)} of ${String(selected)}`;
}

/** Open Accounts in the one currency; the Account every eligible row already sits on is left out. */
export function moveTargets(
  eligible: readonly Entry[],
  currency: CurrencyCode,
  accounts: readonly Account[],
): Account[] {
  const held = new Set(eligible.map((e) => e.accountId));
  const only = held.size === 1 ? ([...held][0] ?? null) : null;
  return openAccountsIn(currency, accounts, only);
}

/** Open Accounts a Copy can land on, from the first eligible row. */
export function copyTargetsFor(eligible: readonly Entry[], accounts: readonly Account[]) {
  const first = eligible[0];
  return first === undefined ? [] : copyTargets(first, accounts);
}

/**
 * Why Account or Copy to account is disabled, or null (D16, Q26): the rows span currencies, or no
 * other open Account holds their currency. An empty plan gives null.
 */
export function targetsHint(
  verb: 'move' | 'copy',
  plan: Pick<BulkPlan, 'eligible' | 'currencies'>,
  accounts: readonly Account[],
): string | null {
  if (plan.currencies.length > 1) return `Select entries in one currency to ${verb}.`;
  const [currency] = plan.currencies;
  if (currency === undefined) return null;
  const targets =
    verb === 'move'
      ? moveTargets(plan.eligible, currency, accounts)
      : copyTargetsFor(plan.eligible, accounts);
  if (targets.length > 0) return null;
  return `No ${verb === 'move' ? 'other open' : 'open'} ${currency} account to ${verb} to.`;
}

/** The Book the dialog starts on: the first eligible row's (D14), or none when it is archived. */
export function firstBookId(eligible: readonly Entry[], books: readonly Book[]): BookId | null {
  const first = eligible[0]?.bookId ?? HOME_BOOK_ID;
  return isBookRefused(first, books, null) ? null : first;
}

/** "3 moved to Cash.", what changed Book with them, then the skip sentences (D2). */
export function movedText(
  count: number,
  name: string,
  skipped: readonly BulkWriteSkip[],
  rebooked: Rebooked | null,
) {
  const moved = `${String(count)} moved to ${name}.`;
  if (rebooked === null) return withSkipLines(moved, skipped);
  const verb = rebooked.count === 1 ? 'is' : 'are';
  return withSkipLines(
    `${moved} ${String(rebooked.count)} ${verb} now in ${rebooked.bookName}.`,
    skipped,
  );
}

/** "Copied 2 to Cash. The originals stay in the closed account." then the skip sentences (D2). */
export const copiedText = (count: number, name: string, skipped: readonly BulkWriteSkip[]) =>
  withSkipLines(
    `Copied ${String(count)} to ${name}. The originals stay in the closed account.`,
    skipped,
  );

/** A bulk write failed (as Category's and Delete's, not in D16). */
export const BULK_MOVE_FAILED_TEXT = 'Could not move the selected entries.';
export const BULK_COPY_FAILED_TEXT = 'Could not copy the selected entries.';
