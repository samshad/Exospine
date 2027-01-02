import {
  parseAccountId,
  type Account,
  type AccountId,
  type AccountType,
} from '../accounts/account';
import { readLast4 } from '../accounts/account-validation';
import { HOME_BOOK_ID, parseBookId, type Book, type BookId } from '../books/book';
import { newBusinessBook } from '../books/book-rules';
import { parseCategoryId, type Category, type CategoryId } from '../categories/category';
import type { CategoryKind } from '../entries/entry-facts';
import type { CurrencyCode } from '../money/currency-code';
import { nameKey } from '../name-key';
import type { CsvFormat } from './csv-detect';
import type { ParsedImportRow } from './csv-parse-row';

export const IMPORTED_ACCOUNT_KEY = '__imported_account__';

export interface AccountTargetDraft {
  readonly key: string;
  readonly label: string;
  readonly explicitCurrency: CurrencyCode | null;
  readonly last4: string | null;
  readonly accountType: AccountType;
  readonly defaultAccountId: AccountId | null;
  readonly newAccount: Account;
  readonly rowCount: number;
}

export function accountTargetKey(row: ParsedImportRow, format: CsvFormat): string {
  if (format === 'bank' && row.accountName === '') return IMPORTED_ACCOUNT_KEY;
  return `${nameKey(row.accountName)}|${row.currency ?? ''}|${row.accountLast4 ?? ''}`;
}

export function matchExistingAccount(
  label: string,
  currency: CurrencyCode | null,
  last4: string | null,
  isImportedFallback: boolean,
  existingAccounts: readonly Account[],
): Account | null {
  if (isImportedFallback) {
    return existingAccounts.find((a) => a.isDefault) ?? existingAccounts[0] ?? null;
  }
  const nk = nameKey(label);
  const named = existingAccounts.filter(
    (a) => nameKey(a.name) === nk && (currency === null || a.currency === currency),
  );
  // Other digits never match. A side without digits is matched by name, after the same digits.
  return (
    named.find((a) => readLast4(a.last4) === last4) ??
    named.find((a) => last4 === null || readLast4(a.last4) === null) ??
    null
  );
}

export function makeNewAccount(
  idRaw: string,
  label: string,
  currency: CurrencyCode,
  last4: string | null,
  type: AccountType,
  sortOrder: number,
): Account {
  const parsed = parseAccountId(idRaw);
  const id = parsed.ok ? parsed.value : (`acc-${String(sortOrder)}` as AccountId);
  return {
    id,
    name: label,
    type,
    last4,
    currency,
    defaultBookId: null,
    colour: null,
    sortOrder,
    isDefault: false,
    isClosed: false,
  };
}

export function resolveBooksForRows(
  rows: readonly ParsedImportRow[],
  existingBooks: readonly Book[],
  generateId: () => string,
): { bookByRow: ReadonlyMap<number, Book>; booksToCreate: readonly Book[] } {
  const homeBook: Book = existingBooks.find((b) => b.id === HOME_BOOK_ID) ?? {
    id: HOME_BOOK_ID,
    name: 'Home',
    kind: 'personal',
    colour: null,
    icon: null,
    sortOrder: 0,
    isDefault: true,
    isArchived: false,
  };
  const firstBusiness = existingBooks.find((b) => b.kind === 'business');
  const createdByName = new Map<string, Book>();
  const bookByRow = new Map<number, Book>();

  for (const row of rows) {
    if (row.bookName === null) continue;
    if (row.bookName === 'Home') {
      bookByRow.set(row.rowNumber, homeBook);
      continue;
    }
    if (row.isPreV1BusinessKeyword && firstBusiness) {
      bookByRow.set(row.rowNumber, firstBusiness);
      continue;
    }
    const targetName = row.isPreV1BusinessKeyword ? 'Business' : row.bookName;
    const nk = nameKey(targetName);
    const existing = existingBooks.find((b) => nameKey(b.name) === nk);
    if (existing) {
      bookByRow.set(row.rowNumber, existing);
      continue;
    }
    let created = createdByName.get(nk);
    if (!created) {
      const idRes = parseBookId(generateId());
      // Built with a stand-in id first, so a fallback id can take the new sort order.
      const book = newBusinessBook({ id: HOME_BOOK_ID, name: targetName, colour: null }, [
        homeBook,
        ...existingBooks,
        ...createdByName.values(),
      ]);
      const id: BookId = idRes.ok ? idRes.value : (`book-${String(book.sortOrder)}` as BookId);
      created = { ...book, id };
      createdByName.set(nk, created);
    }
    bookByRow.set(row.rowNumber, created);
  }

  return { bookByRow, booksToCreate: [...createdByName.values()] };
}

// `cat-utilities` before and after the full list: a file may use either name.
const UTILITIES_NAMES = ['utilities', 'bills and utilities'];

export interface ResolvedCategories {
  readonly categoryByRow: ReadonlyMap<number, { category: Category; subcategory: Category | null }>;
  readonly newCategories: readonly Category[];
  /** New main Categories whose Kind the file does not name; it is guessed once Entries are known. */
  readonly guessedCategoryIds: ReadonlySet<CategoryId>;
}

export function resolveCategoriesForRows(
  rows: readonly ParsedImportRow[],
  promotedTransfers: ReadonlySet<number>,
  existingCategories: readonly Category[],
  generateId: () => string,
): ResolvedCategories {
  const standardRows = rows.filter(
    (r) => r.kind === 'standard' && !promotedTransfers.has(r.rowNumber),
  );
  const effectiveCatName = (r: ParsedImportRow): string => {
    if (r.categoryName !== '') return r.categoryName;
    return r.direction === 'inflow' ? 'Other Income' : 'Other Expense';
  };

  // The first Kind the file names for a main Category name, on any of its rows.
  const fileKinds = new Map<string, CategoryKind>();
  for (const r of standardRows) {
    const nk = nameKey(effectiveCatName(r));
    if (r.categoryKind !== null && !fileKinds.has(nk)) fileKinds.set(nk, r.categoryKind);
  }

  const guessedCategoryIds = new Set<CategoryId>();
  const createdMain = new Map<string, Category>();
  const createdSub = new Map<string, Category>();
  const categoryByRow = new Map<number, { category: Category; subcategory: Category | null }>();
  let nextSort = existingCategories.reduce((m, c) => Math.max(m, c.sortOrder + 1), 1);
  const utilities = existingCategories.find(
    (c) =>
      c.id === 'cat-utilities' &&
      c.kind === 'expense' &&
      c.parentId === null &&
      UTILITIES_NAMES.includes(nameKey(c.name)),
  );

  for (const r of standardRows) {
    const catName = effectiveCatName(r);
    const nk = nameKey(catName);
    const rowKind: CategoryKind =
      r.categoryKind ?? (r.direction === 'inflow' ? 'income' : 'expense');
    const builtIn = UTILITIES_NAMES.includes(nk) ? utilities : undefined;
    let main =
      existingCategories.find(
        (c) => c.parentId === null && c.kind === rowKind && nameKey(c.name) === nk,
      ) ??
      (rowKind === 'expense' ? builtIn : undefined) ??
      existingCategories.find((c) => c.parentId === null && nameKey(c.name) === nk) ??
      // Money in without a Kind in the file may be a refund of a bill.
      ((r.categoryKind ?? fileKinds.get(nk)) !== 'income' ? builtIn : undefined) ??
      createdMain.get(nk);

    if (!main) {
      const fileKind = fileKinds.get(nk);
      const idRes = parseCategoryId(generateId());
      const id: CategoryId = idRes.ok ? idRes.value : (`cat-${String(nextSort)}` as CategoryId);
      main = {
        id,
        name: catName,
        kind: r.categoryKind ?? fileKind ?? 'expense',
        parentId: null,
        colour: r.categoryColour,
        icon: r.categoryIcon || null,
        emoji: r.categoryEmoji || null,
        sortOrder: nextSort++,
        isArchived: false,
      };
      createdMain.set(nk, main);
      if (fileKind === undefined) guessedCategoryIds.add(id);
    }

    let sub: Category | null = null;
    if (r.subcategoryName !== '') {
      const subNk = `${main.id}|${nameKey(r.subcategoryName)}`;
      sub =
        existingCategories.find(
          (c) => c.parentId === main.id && nameKey(c.name) === nameKey(r.subcategoryName),
        ) ??
        createdSub.get(subNk) ??
        null;
      if (!sub) {
        const idRes = parseCategoryId(generateId());
        const id: CategoryId = idRes.ok ? idRes.value : (`sub-${String(nextSort)}` as CategoryId);
        sub = {
          id,
          name: r.subcategoryName,
          kind: main.kind,
          parentId: main.id,
          colour: null,
          icon: null,
          emoji: null,
          sortOrder: nextSort++,
          isArchived: false,
        };
        createdSub.set(subNk, sub);
      }
    }

    categoryByRow.set(r.rowNumber, { category: main, subcategory: sub });
  }

  return {
    categoryByRow,
    newCategories: [...createdMain.values(), ...createdSub.values()],
    guessedCategoryIds,
  };
}
