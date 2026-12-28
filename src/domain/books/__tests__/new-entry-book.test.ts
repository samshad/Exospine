import { describe, expect, it } from 'vitest';

import {
  accountForCorrection,
  balanceCorrectionEntry,
  bookOfCopy,
  buildImportPlan,
  detectCsvFormat,
  HOME_BOOK_ID,
  newEntryBook,
  newTransfer,
  parseCsvText,
  utcMillis,
  type Account,
  type Book,
  type BookId,
  type CivilDate,
  type CurrencyCode,
  type EntryId,
  type MinorUnits,
} from '../..';
import { acc, biz, input, must, to } from '../../entries/__tests__/transfer-fixtures';

const home = biz('home', { id: HOME_BOOK_ID, name: 'Home', kind: 'personal', isDefault: true });
const def = biz('def');
const retired = biz('retired', { isArchived: true });
const viewed = biz('viewed');
const books = [home, def, retired, viewed];

const accountWith = (defaultBookId: BookId | null) =>
  acc('chequing', { name: 'Chequing', currency: 'USD' as CurrencyCode, defaultBookId });

const VIEWED: readonly { viewedName: string; viewedBook: Book | undefined }[] = [
  { viewedName: 'an active', viewedBook: viewed },
  { viewedName: 'an archived', viewedBook: retired },
  { viewedName: 'no', viewedBook: undefined },
];
const DEFAULTS = [
  { defaultName: 'active', defaultBookId: def.id },
  { defaultName: 'archived', defaultBookId: retired.id },
  { defaultName: 'unset', defaultBookId: null },
] as const;

/** Worked by hand: [default Book kind, viewed Book kind, the Book of a new row]. */
const EXPECTED: Record<string, string> = {
  'active/an active': 'def',
  'active/an archived': 'def',
  'active/no': 'def',
  'archived/an active': 'viewed',
  'archived/an archived': 'home',
  'archived/no': 'home',
  'unset/an active': 'viewed',
  'unset/an archived': 'home',
  'unset/no': 'home',
};
/** An import row and a correction view no Book. */
const UNVIEWED = { active: 'def', archived: 'home', unset: 'home' } as const;

const CASES = DEFAULTS.flatMap((d) => VIEWED.map((v) => ({ ...d, ...v })));

function importedBook(account: Account): BookId | undefined {
  const table = parseCsvText('date,description,amount,account\n2026-08-10,x,-5.00,Chequing');
  if (!table.ok) throw new Error('unparsed');
  const { format, bankMap } = detectCsvFormat(table.value);
  let seq = 0;
  const plan = buildImportPlan({
    table: table.value,
    format,
    bankMap,
    existingBooks: books,
    existingAccounts: [account],
    existingCategories: [],
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: account.currency,
    now: utcMillis(1),
    generateId: () => `gen-${String(++seq)}`,
  });
  return plan.entriesToSave[0]?.bookId;
}

describe('newEntryBook (plan 5.1 row 4)', () => {
  it.each(CASES)(
    'default Book $defaultName with $viewedName viewed Book',
    ({ defaultName, viewedName, defaultBookId, viewedBook }) => {
      expect(newEntryBook(accountWith(defaultBookId), books, viewedBook)).toBe(
        EXPECTED[`${defaultName}/${viewedName}`],
      );
    },
  );

  it('with no Account takes the active viewed Book, else Home', () => {
    expect(VIEWED.map((v) => newEntryBook(undefined, books, v.viewedBook))).toEqual([
      'viewed',
      'home',
      'home',
    ]);
  });
});

describe('the same Account and Books through each new row (plan 5.1 row 5)', () => {
  it.each(CASES)(
    'copy and Transfer: default $defaultName, $viewedName viewed Book',
    ({ defaultName, viewedName, defaultBookId, viewedBook }) => {
      const account = accountWith(defaultBookId);
      const [out] = must(newTransfer(input({ from: account, to, books, viewedBook })));
      const expected = EXPECTED[`${defaultName}/${viewedName}`];
      expect(bookOfCopy(account, { books, viewedBook })).toBe(expected);
      expect(out.bookId).toBe(expected);
    },
  );

  it.each(DEFAULTS)(
    'import row and correction: default $defaultName',
    ({ defaultName, defaultBookId }) => {
      const account = accountWith(defaultBookId);
      const correction = balanceCorrectionEntry({
        id: 'e1' as EntryId,
        account: accountForCorrection(account, books),
        direction: 'inflow',
        amount: 5 as MinorUnits,
        occurredOn: '2026-05-10' as CivilDate,
        title: '',
        now: utcMillis(1),
      });
      expect(importedBook(account)).toBe(UNVIEWED[defaultName]);
      expect(correction.bookId).toBe(UNVIEWED[defaultName]);
    },
  );
});
