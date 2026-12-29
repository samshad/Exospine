import {
  type Account,
  countedLabel,
  ENTRIES_USAGE_LABEL,
  filingPeriodName,
  isOnClosedAccount,
  isSubcategory,
  type ItemType,
  loanRefusedText,
  type ParentKind,
  type RecentlyDeletedItem,
  type RestoreCheck,
  SAVED_REPORTS_MAX,
} from '@/domain';
import {
  entriesRestoredText,
  type LostLinks,
  withLostLinks,
} from '@/domain/recently-deleted/lost-link-text';
import { REFUSED_WRITE_TEXT } from '@/domain/refused-write';
import {
  ACCOUNT_TEXT,
  BOOK_TEXT,
  CATEGORY_TEXT,
  LOAN_TEXT,
  SUBCATEGORY_TEXT,
} from '@/shared/lib/common-texts';
import { savedReportsFullText } from '@/shared/lib/name-texts';

/** A dialog that only says why an item stays in Recently Deleted; its one button is OK (D6). */
export interface Refusal {
  title: string;
  body: string;
}

const RESTORED_TEXT: Record<ItemType, string> = {
  entry: 'Entry restored',
  transfer: 'Transfer restored',
  account: 'Account restored',
  category: 'Category restored',
  book: 'Book restored',
  budget: 'Budget restored',
  goal: 'Goal restored',
  loan: 'Loan restored',
  'tax-rate': 'Tax Rate restored',
  'saved-report': 'Saved Report restored',
  'tax-filing': 'Tax Filing restored',
};

/** The linked item that is in Recently Deleted: the Entry restores with it, or without the link. */
export type LinkNoun = 'budget' | 'goal' | 'loan';

/** A Subcategory item is a `category` item whose Category has a parent. */
export const isSubcategoryItem = (item: Pick<RecentlyDeletedItem, 'payload'>): boolean =>
  item.payload.type === 'category' && isSubcategory(item.payload.category);

export const restoredText = (item: Pick<RecentlyDeletedItem, 'itemType' | 'payload'>) =>
  isSubcategoryItem(item) ? 'Subcategory restored' : RESTORED_TEXT[item.itemType];

export const restoreFailedText = (reason: string) => `Could not restore: ${reason}`;
export const deletedForeverText = (title: string) => `Deleted forever: ${title}`;
export const deleteFailedText = (reason: string) => `Could not delete: ${reason}`;
export const emptiedText = 'Recently Deleted emptied';
export const emptyFailedText = (reason: string) => `Could not empty: ${reason}`;

export { goneText } from '@/shared/lib/undo-gone';

const PARENT_NAMES: Record<ParentKind, string> = {
  account: ACCOUNT_TEXT,
  category: CATEGORY_TEXT,
  subcategory: SUBCATEGORY_TEXT,
  book: BOOK_TEXT,
  loan: LOAN_TEXT,
};

/**
 * Non-spec: how many came back from "Restore all", how many stayed, and how to see why: a single
 * Restore gives a reason or a choice for every kind of item that stays. `lost`: the links the ones
 * that came back are without, said before those that stayed.
 */
export function groupRestoreText(restored: number, kept: number, lost?: LostLinks): string {
  const back = withLostLinks(entriesRestoredText(restored), restored, lost);
  if (kept === 0) return back;
  const [pronoun, which] = kept === 1 ? ['it', 'it'] : ['they', 'one of them'];
  const stayed = `${countedLabel(kept, ENTRIES_USAGE_LABEL)} stayed in Recently Deleted because ${pronoun} cannot be restored yet. Restore ${which} on its own to see why.`;
  if (restored === 0) return `Nothing was restored. ${stayed}`;
  // The lost links end with their own full stop.
  return `${back}${lost === undefined ? '.' : ''} ${stayed}`;
}

function nameKind(item: RecentlyDeletedItem): string {
  if (item.itemType === 'book') return 'book';
  if (item.itemType === 'tax-rate') return 'tax rate';
  if (item.itemType === 'saved-report') return 'saved report';
  return isSubcategoryItem(item) ? 'subcategory' : 'category';
}

function closedHalves(item: RecentlyDeletedItem, accounts: readonly Account[]): number {
  return item.accountIds.filter((accountId) => isOnClosedAccount({ accountId }, accounts)).length;
}

function noOpenAccount(item: RecentlyDeletedItem): Refusal {
  const entry = item.payload.type === 'entry' ? item.payload.entry : null;
  // Only an Entry meets this check; for any other item the currency is left unsaid.
  const inCurrency = entry === null ? '' : ` in ${entry.currency}`;
  // Non-spec bodies: a Balance Correction never moves (ADR 0021), so it gets its own line.
  return entry?.kind === 'balance-correction'
    ? {
        title: 'Cannot restore entry',
        body: "A closed account's balance can't change, so this correction can't be restored.",
      }
    : {
        title: 'Cannot restore entry',
        body: `The account for this entry is closed, and there is no open account in the same currency to move it to. Add an account${inCurrency}, then try again.`,
      };
}

function periodAlreadyFiled({ payload, title }: RecentlyDeletedItem): Refusal {
  // Only a Tax Filing meets this check; the title stands in for any other item.
  const period = payload.type === 'tax-filing' ? filingPeriodName(payload.filing) : title;
  return {
    title: 'Cannot restore tax filing',
    body: `${period} is already marked as filed. Unmark that filing first, then restore this one.`,
  };
}

/** The refusal for a check that stops a restore, or null when the owner can still choose (a closed Account) or nothing stops it. */
export function refusalFor(
  check: RestoreCheck,
  item: RecentlyDeletedItem,
  accounts: readonly Account[],
): Refusal | null {
  switch (check.kind) {
    case 'ok':
    case 'account-closed':
    case 'budget-in-recently-deleted':
    case 'goal-in-recently-deleted':
    case 'loan-in-recently-deleted':
      return null;
    case 'loan-refused':
      return {
        title: 'Cannot restore entry',
        body: loanRefusedText(check.reason),
      };
    case 'no-open-account':
      return noOpenAccount(item);
    case 'transfer-half-closed':
      return {
        title: 'Cannot restore transfer',
        body:
          closedHalves(item, accounts) >= 2
            ? 'Both accounts for this transfer are closed, so neither half can be restored.'
            : 'One account for this transfer is closed, so the transfer cannot be restored.',
      };
    case 'transfer-mismatch':
      return {
        title: `Cannot restore ${item.itemType === 'goal' ? 'goal' : 'transfer'}`,
        body: REFUSED_WRITE_TEXT['transfer-broken'],
      };
    case 'parent-in-recently-deleted':
      return {
        title: `${PARENT_NAMES[check.parent]} is in Recently Deleted`,
        body: `Restore the ${check.parent} first, then restore this item.`,
      };
    case 'name-taken':
      return {
        title: 'Name already in use',
        body: `Rename the existing ${nameKind(item)} first, then restore this one.`,
      };
    case 'saved-reports-full':
      return {
        title: 'Cannot restore saved report',
        body: `${savedReportsFullText(SAVED_REPORTS_MAX)} Delete a saved report you no longer need, then try again.`,
      };
    case 'period-already-filed':
      return periodAlreadyFiled(item);
    case 'parent-gone':
      return {
        title: `${PARENT_NAMES[check.parent]} is gone`,
        body: `The ${check.parent} was deleted for good, so this item cannot be restored.`,
      };
  }
}

/** The Restore may have been written, but nobody could look: the person must, before a second try. */
export const RESTORE_UNCHECKED_TEXT =
  'Could not check whether this was restored. Look in Recently Deleted before you try again.';

/**
 * Why a Restore that waited to be saved was refused after all: its dialog is closed by then, so a
 * choice that is open again is said in words. `picked`: the person had picked another Account for
 * it. Null when nothing stops it.
 */
export function lateRefusalText(
  check: RestoreCheck,
  item: RecentlyDeletedItem,
  accounts: readonly Account[],
  picked: boolean,
): string | null {
  switch (check.kind) {
    case 'account-closed':
      return restoreFailedText(
        picked
          ? 'the account you picked is closed now. Restore the entry again and pick another.'
          : 'the account of this entry is closed now. Restore the entry again and pick another account.',
      );
    case 'budget-in-recently-deleted':
    case 'goal-in-recently-deleted': {
      const noun: LinkNoun = check.kind === 'budget-in-recently-deleted' ? 'budget' : 'goal';
      return restoreFailedText(
        `the ${noun} is in Recently Deleted. Restore the entry again to choose.`,
      );
    }
    case 'loan-in-recently-deleted':
      return lateRefusalText(
        { kind: 'parent-in-recently-deleted', parent: 'loan' },
        item,
        accounts,
        picked,
      );
    default:
      return refusalFor(check, item, accounts)?.body ?? null;
  }
}

export const LOAD_FAILED_LIST_TEXT = 'Could not load Recently Deleted.';
