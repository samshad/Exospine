import type { Account, AccountId, AccountType } from '../accounts/account';
import type { Attachment } from '../attachments';
import type { Book } from '../books/book';
import type { BudgetKind } from '../budgets/budget';
import type { Category, CategoryId } from '../categories/category';
import type { UtcMillis } from '../dates/instant';
import type { Entry, EntryId } from '../entries/entry';
import type { CategoryKind } from '../entries/entry-facts';
import type { CurrencyCode } from '../money/currency-code';
import type { CurrencyRegistry } from '../money/currency-registry';
import type { PlannedAttachment } from './csv-attachments';
import type { BankColumnMap, CsvFormat } from './csv-detect';
import type { DuplicateChoice, PossibleDuplicate, SavedEntryFact } from './csv-duplicates';
import type { AccountTargetDraft } from './csv-import-match';
import type { TransferPairingResult } from './csv-pair';
import type { ParsedImportRow } from './csv-parse-row';
import type { ParsedCsvRow, ParsedCsvTable } from './csv-rfc4180';

export interface AccountMappingItem {
  readonly key: string;
  readonly label: string;
  readonly currency: CurrencyCode;
  readonly last4: string | null;
  readonly accountType: AccountType;
  readonly matchedAccountId: AccountId | null;
  readonly newAccount: Account | null;
  readonly isClosedMatch: boolean;
  readonly rowCount: number;
}

export interface ImportCounts {
  readonly entriesToSave: number;
  readonly alreadyPresent: number;
  readonly intoClosedAccounts: number;
  readonly archivedCategories: number;
  readonly archivedBooks: number;
  readonly oneSidedTransfers: number;
  readonly rowsSkipped: number;
  /** Possible duplicates the person chose to skip. */
  readonly duplicatesSkipped: number;
}

export interface ImportOverrides {
  readonly accountMappings?: Readonly<Record<string, AccountId | 'new'>>;
  /** By the `nameKey` of a new main Category: its id is new in every plan. */
  readonly categoryKinds?: Readonly<Record<string, CategoryKind>>;
  /** By `duplicateKey`. */
  readonly duplicateChoices?: Readonly<Record<string, DuplicateChoice>>;
}

export interface ImportBudget {
  readonly id: string;
  /** Only Automatic Budgets can be an Excluded Budget (02 §3). */
  readonly kind: BudgetKind;
  readonly currency: CurrencyCode;
}

/** What a row's `goal_id` is checked against: it must exist and share the Entry's currency. */
export interface ImportGoal {
  readonly id: string;
  readonly currency: CurrencyCode;
}

/** What a saved Transfer half is checked by. */
export type SavedHalf = Pick<
  Entry,
  'transferGroup' | 'direction' | 'amount' | 'currency' | 'accountId' | 'goalId' | 'goalTakesOut'
>;

/** A row of the file whose Transfer group is already saved, in whole or in part. */
export interface SavedSide {
  readonly halves: readonly SavedHalf[];
  /** The currency the row states itself, or null. */
  readonly statedCurrency: CurrencyCode | null;
  /** The row's own `goal_id`, or null. */
  readonly namedGoalId: string | null;
  /** The row's own group when it cannot join; made once, so every plan has the same. */
  readonly spareGroup: string;
}

export interface BuildImportPlanInput {
  /** The saved Transfer halves, from the same Entries as `existingEntryIds`. */
  readonly existingTransferHalves?: readonly SavedHalf[];
  /** The saved Posted and Scheduled Entries with an Account, read with `existingEntryIds`. */
  readonly existingEntryFacts?: readonly SavedEntryFact[];
  readonly table: ParsedCsvTable;
  readonly format: CsvFormat;
  readonly bankMap?: BankColumnMap;
  readonly existingBooks: readonly Book[];
  readonly existingAccounts: readonly Account[];
  readonly existingCategories: readonly Category[];
  readonly existingEntryIds: ReadonlySet<string>;
  /** Budgets a row's `budget_id` may point to (archived ones too). */
  readonly existingBudgets: readonly ImportBudget[];
  /** Goals a row's `goal_id` may point to (archived ones too). */
  readonly existingGoals: readonly ImportGoal[];
  readonly mainCurrency: CurrencyCode;
  readonly now: UtcMillis;
  readonly generateId: () => string;
  readonly registry?: CurrencyRegistry;
}

export interface PlanBase {
  readonly format: CsvFormat;
  readonly tableHeaders: readonly string[];
  readonly bankMap?: BankColumnMap;
  readonly registry?: CurrencyRegistry;
  /** Rows with a null amount, read again with their Account's currency. */
  readonly waitingRows: ReadonlyMap<number, ParsedCsvRow>;
  readonly existingAccounts: readonly Account[];
  readonly existingCategories: readonly Category[];
  readonly existingBudgets: readonly ImportBudget[];
  readonly existingGoals: readonly ImportGoal[];
  readonly savedEntries: readonly SavedEntryFact[];
  readonly now: UtcMillis;
  readonly rows: readonly ParsedImportRow[];
  readonly rowEntryIds: ReadonlyMap<number, EntryId>;
  /** By row number; the ids are made once, so every plan has the same. */
  readonly rowAttachments: ReadonlyMap<number, readonly PlannedAttachment[]>;
  readonly rowAccountKeys: ReadonlyMap<number, string>;
  readonly accountDrafts: readonly AccountTargetDraft[];
  readonly pairing: TransferPairingResult;
  /** By row number. */
  readonly savedSides: ReadonlyMap<number, SavedSide>;
  readonly bookByRow: ReadonlyMap<number, Book>;
  readonly existingBooks: readonly Book[];
  readonly booksToCreate: readonly Book[];
  readonly categoryByRow: ReadonlyMap<number, { category: Category; subcategory: Category | null }>;
  readonly newCategories: readonly Category[];
  readonly guessedCategoryIds: ReadonlySet<CategoryId>;
  readonly parseSkipped: readonly string[];
  readonly alreadyPresent: number;
  readonly baseNotes: readonly string[];
}

export interface ImportPlan {
  readonly format: CsvFormat;
  readonly booksToCreate: readonly Book[];
  readonly accountsToCreate: readonly Account[];
  readonly categoriesToCreate: readonly Category[];
  readonly entriesToSave: readonly Entry[];
  /** Only of Entries in `entriesToSave`. */
  readonly attachmentsToSave: readonly Attachment[];
  readonly accountMappings: readonly AccountMappingItem[];
  readonly newCategories: readonly Category[];
  readonly newBooks: readonly Book[];
  readonly notes: readonly string[];
  readonly skippedRows: readonly string[];
  readonly counts: ImportCounts;
  readonly possibleDuplicates: readonly PossibleDuplicate[];
  readonly overrides: ImportOverrides;
  readonly _base: PlanBase;
}
