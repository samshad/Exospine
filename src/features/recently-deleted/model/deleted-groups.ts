import {
  type Account,
  type CurrencyCode,
  type Entry,
  formatCivilDate,
  type ItemType,
  OTHER_ACCOUNT_NAME,
  parseCivilDate,
  signedAmount,
  type RecentlyDeletedItem,
  type RetentionDays,
  TRANSFER_FROM_TEXT,
  TRANSFER_TEXT,
  TRANSFER_TO_TEXT,
} from '@/domain';
import {
  ACCOUNT_TEXT,
  BOOK_TEXT,
  BUDGET_TEXT,
  CATEGORY_TEXT,
  GOAL_TEXT,
  LOAN_TEXT,
  SUBCATEGORY_TEXT,
} from '@/shared/lib/common-texts';

import { isSubcategoryItem } from './restore-messages';

/** One side of a deleted Transfer, as the contents dialog lists it. */
export interface DeletedHalf {
  id: string;
  label: typeof TRANSFER_FROM_TEXT | typeof TRANSFER_TO_TEXT;
  accountName: string;
  /** Signed Minor Units: negative leaves the Account. */
  value: number;
  currency: CurrencyCode;
}

/** What one card on the page shows. */
export interface DeletedRow {
  id: string;
  itemType: ItemType;
  /** The kind badge: `Entry`, `Transfer`, and so on. */
  badge: string;
  title: string;
  /** Signed for an Entry; a Transfer is shown unsigned (`neutral`). */
  amount: { value: number; currency: CurrencyCode; neutral: boolean } | null;
  dateText: string | null;
  accountText: string;
  /** Both halves of a Transfer, From first; empty for every other item. */
  halves: readonly DeletedHalf[];
  /** Names of a Category item's Subcategories, then its Saved Titles; empty for every other item. */
  contents: readonly string[];
}

export interface DeletedGroup {
  groupId: string;
  items: readonly DeletedRow[];
}

const BADGES: Record<ItemType, string> = {
  entry: 'Entry',
  transfer: TRANSFER_TEXT,
  account: ACCOUNT_TEXT,
  category: CATEGORY_TEXT,
  book: BOOK_TEXT,
  budget: BUDGET_TEXT,
  goal: GOAL_TEXT,
  loan: LOAN_TEXT,
  'tax-rate': 'Tax Rate',
  'saved-report': 'Saved Report',
  'tax-filing': 'Tax Filing',
};

/** The badge word of an item type, e.g. "Loan" (the link dialog's title reads it too). */
export const badgeFor = (type: ItemType): string => BADGES[type];

/** "Entries you deleted stay here for 30 days, on every device. ..." (03 §2.7.6). */
export const introText = (days: RetentionDays) =>
  `Entries you deleted stay here for ${String(days)} days, on every device. Restore one to bring it back everywhere.`;

export const groupHeaderText = (count: number) =>
  `Deleted together \u00b7 ${String(count)} entries`;

export const emptyText = 'Nothing was deleted lately.';

/** A Subcategory is a `category` item whose Category has a parent. */
const badgeOf = (item: RecentlyDeletedItem): string =>
  isSubcategoryItem(item) ? SUBCATEGORY_TEXT : BADGES[item.itemType];

function contentsOf(item: RecentlyDeletedItem): string[] {
  if (item.payload.type !== 'category') return [];
  return [
    ...item.payload.subcategories.map((sub) => sub.name),
    ...item.payload.savedTitles.map((title) => title.pattern),
  ];
}

const signed = (entry: Entry): number => signedAmount(entry, entry.direction).amount;

function dateText(entryDate: string | null): string | null {
  if (entryDate === null) return null;
  const parsed = parseCivilDate(entryDate);
  return parsed.ok ? formatCivilDate(parsed.value) : null;
}

function halvesOf(item: RecentlyDeletedItem, names: (id: string | null) => string): DeletedHalf[] {
  if (item.payload.type !== 'transfer') return [];
  return item.payload.halves.map((half) => ({
    id: half.id,
    label: half.direction === 'outflow' ? TRANSFER_FROM_TEXT : TRANSFER_TO_TEXT,
    accountName: names(half.accountId),
    value: signed(half),
    currency: half.currency,
  }));
}

/** An Account's currency; a Budget or Goal shows none (its Accounts are a filter, not a path); else the Accounts, arrow-joined for a Transfer. */
function accountTextOf(item: RecentlyDeletedItem, names: (id: string | null) => string): string {
  if (item.payload.type === 'account') return item.payload.account.currency;
  if (
    item.payload.type === 'budget' ||
    item.payload.type === 'goal' ||
    item.payload.type === 'loan'
  )
    return '';
  return item.accountIds.map((id) => names(id)).join(' \u2192 ');
}

function toRow(item: RecentlyDeletedItem, accounts: readonly Account[]): DeletedRow {
  const names = (id: string | null) =>
    accounts.find((account) => account.id === id)?.name ?? OTHER_ACCOUNT_NAME;
  const { payload } = item;
  const amount =
    item.amountMinor === null || item.currency === null
      ? null
      : {
          value: payload.type === 'entry' ? signed(payload.entry) : item.amountMinor,
          currency: item.currency as CurrencyCode,
          neutral: payload.type !== 'entry',
        };
  return {
    id: item.id,
    itemType: item.itemType,
    badge: badgeOf(item),
    title: item.title,
    amount,
    dateText: dateText(item.entryDate),
    accountText: accountTextOf(item, names),
    halves: halvesOf(item, names),
    contents: contentsOf(item),
  };
}

/** Items of one delete action sit together, in the order of the newest item; the list is newest first. */
export function buildGroups(
  items: readonly RecentlyDeletedItem[],
  accounts: readonly Account[],
): DeletedGroup[] {
  const groups = new Map<string, DeletedRow[]>();
  for (const item of items) {
    const rows = groups.get(item.groupId) ?? [];
    rows.push(toRow(item, accounts));
    groups.set(item.groupId, rows);
  }
  return [...groups].map(([groupId, rows]) => ({ groupId, items: rows }));
}
