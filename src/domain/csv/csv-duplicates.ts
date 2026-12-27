/** Rows of a CSV file without an id that look like Entries already saved (ADR 0059). */
import { accountLabel } from '../accounts/account-label';
import type { Account, AccountId } from '../accounts/account';
import type { CivilDate } from '../dates/civil-date';
import type { Direction } from '../entries/entry-facts';
import type { CurrencyCode } from '../money/currency-code';
import type { MinorUnits } from '../money/money';

/** What a saved Posted or Scheduled Entry is matched by, and named by. */
export interface SavedEntryFact {
  readonly accountId: AccountId;
  readonly occurredOn: CivilDate;
  readonly direction: Direction;
  readonly amount: MinorUnits;
  readonly title: string;
}

export type DuplicateChoice = 'skip' | 'save';

export interface PossibleDuplicate {
  readonly key: string;
  readonly rowNumber: number;
  readonly date: CivilDate;
  readonly title: string;
  readonly amount: MinorUnits;
  readonly currency: CurrencyCode;
  readonly direction: Direction;
  readonly accountName: string;
  /** The title of the saved Entry the row met. */
  readonly savedTitle: string;
  /** Null is not chosen yet. */
  readonly choice: DuplicateChoice | null;
}

export interface RowFacts {
  readonly rowNumber: number;
  readonly occurredOn: CivilDate;
  readonly direction: Direction;
  readonly amount: MinorUnits;
  readonly title: string;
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
  saved: readonly SavedEntryFact[],
  choices: Readonly<Record<string, DuplicateChoice>>,
) {
  const unanswered = new Map<string, SavedEntryFact[]>();
  for (const fact of saved) {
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
        amount: row.amount,
        currency: account.currency,
        direction: row.direction,
        accountName: accountLabel(account),
        savedTitle: met.title,
        choice,
      });
      return choice === 'skip';
    },
  };
}
