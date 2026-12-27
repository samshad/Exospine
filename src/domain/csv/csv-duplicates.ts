/** Rows of a CSV file without an id that look like Entries already saved (ADR 0059). */
import { accountLabel } from '../accounts/account-label';
import type { Account, AccountId } from '../accounts/account';
import type { Category, CategoryId } from '../categories/category';
import { categoryPathLabel } from '../categories/category-label';
import type { CivilDate } from '../dates/civil-date';
import type { Direction, EntryKind } from '../entries/entry-facts';
import type { CurrencyCode } from '../money/currency-code';
import type { MinorUnits } from '../money/money';

/** What a saved Posted or Scheduled Entry is matched by, and named by. */
export interface SavedEntryFact {
  readonly accountId: AccountId;
  readonly occurredOn: CivilDate;
  readonly direction: Direction;
  readonly amount: MinorUnits;
  readonly title: string;
  readonly kind: EntryKind;
  readonly categoryId: CategoryId | null;
  readonly subcategoryId: CategoryId | null;
}

export type DuplicateChoice = 'skip' | 'save';

/** What a row or a saved Entry is named by; the title may be empty. */
export interface DuplicateName {
  readonly title: string;
  readonly kind: EntryKind;
  /** The Category as it reads in a list, or null. */
  readonly categoryName: string | null;
}

export interface PossibleDuplicate extends DuplicateName {
  readonly key: string;
  readonly rowNumber: number;
  readonly date: CivilDate;
  readonly amount: MinorUnits;
  readonly currency: CurrencyCode;
  /** Of the row and of the saved Entry alike. */
  readonly direction: Direction;
  readonly accountName: string;
  /** The saved Entry the row met. */
  readonly saved: DuplicateName;
  /** Null is not chosen yet. */
  readonly choice: DuplicateChoice | null;
}

export interface RowFacts extends DuplicateName {
  readonly rowNumber: number;
  readonly occurredOn: CivilDate;
  readonly direction: Direction;
  readonly amount: MinorUnits;
}

/** By Account too, so a choice made against one Account never holds for another. */
export const duplicateKey = (rowNumber: number, accountId: AccountId): string =>
  `${String(rowNumber)}:${accountId}`;

export const missingDuplicateChoices = (found: readonly PossibleDuplicate[]): number =>
  found.filter((d) => d.choice === null).length;

const sameAs = (
  accountId: AccountId,
  fact: Pick<SavedEntryFact, 'occurredOn' | 'direction' | 'amount'>,
): string => JSON.stringify([accountId, fact.occurredOn, fact.direction, fact.amount]);

/** Asked about each row once, in file order: a saved Entry answers for one row at most. */
export function duplicateMatcher(
  base: {
    readonly savedEntries: readonly SavedEntryFact[];
    readonly existingCategories: readonly Category[];
  },
  choices: Readonly<Record<string, DuplicateChoice>>,
) {
  const unanswered = new Map<string, SavedEntryFact[]>();
  for (const fact of base.savedEntries) {
    const same = sameAs(fact.accountId, fact);
    const list = unanswered.get(same);
    if (list) list.push(fact);
    else unanswered.set(same, [fact]);
  }
  const found: PossibleDuplicate[] = [];

  return {
    found,
    /** True when the person chose to skip the row. */
    skips(row: RowFacts, account: Account): boolean {
      const met = unanswered.get(sameAs(account.id, row))?.shift();
      if (met === undefined) return false;
      const key = duplicateKey(row.rowNumber, account.id);
      const choice = choices[key] ?? null;
      found.push({
        key,
        rowNumber: row.rowNumber,
        date: row.occurredOn,
        title: row.title,
        kind: row.kind,
        // A file leaves it empty.
        categoryName: row.categoryName === '' ? null : row.categoryName,
        amount: row.amount,
        currency: account.currency,
        direction: row.direction,
        accountName: accountLabel(account),
        saved: {
          title: met.title,
          kind: met.kind,
          categoryName: categoryPathLabel(
            met.categoryId,
            met.subcategoryId,
            base.existingCategories,
          ),
        },
        choice,
      });
      return choice === 'skip';
    },
  };
}
