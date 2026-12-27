import { describe, expect, it } from 'vitest';

import {
  applyImportEdits,
  buildImportPlan,
  detectCsvFormat,
  encodeEntriesCsv,
  HOME_BOOK_ID,
  parseCsvText,
  type Account,
  type AccountId,
  type Book,
  type BookId,
  type CsvFormat,
  type CurrencyCode,
  type Entry,
  type ImportPlan,
  utcMillis,
} from '../../index';

const cad = 'CAD' as CurrencyCode;

function book(id: string, name: string, over: Partial<Book> = {}): Book {
  return {
    id: id as BookId,
    name,
    kind: 'business',
    colour: null,
    icon: null,
    sortOrder: 1,
    isDefault: false,
    isArchived: false,
    ...over,
  };
}
const home = book('home', 'Home', {
  id: HOME_BOOK_ID,
  kind: 'personal',
  sortOrder: 0,
  isDefault: true,
});
const shop = book('shop', 'Shop');
const studio = book('studio', 'Studio', { sortOrder: 2 });
const gone = book('gone', 'Gone', { sortOrder: 3, isArchived: true });

function account(id: string, name: string, defaultBookId: BookId | null): Account {
  return {
    id: id as AccountId,
    name,
    type: 'chequing' as Account['type'],
    last4: null,
    currency: cad,
    defaultBookId,
    colour: null,
    sortOrder: 1,
    isDefault: false,
    isClosed: false,
  };
}
const biz = account('biz', 'Biz', shop.id);
const art = account('art', 'Art', studio.id);
const plain = account('plain', 'Plain', null);
const old = account('old', 'Old', gone.id);

function planFor(
  lines: readonly string[],
  existingBooks: readonly Book[] = [home, shop, studio, gone],
): ImportPlan {
  const parsed = parseCsvText(lines.join('\n'));
  if (!parsed.ok) throw new Error('unparsed');
  const { format, bankMap } = detectCsvFormat(parsed.value);
  let seq = 0;
  return buildImportPlan({
    table: parsed.value,
    format,
    bankMap,
    existingBooks,
    existingAccounts: [biz, art, plain, old],
    existingCategories: [],
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: cad,
    now: utcMillis(1),
    generateId: () => `gen-${String(++seq)}`,
  });
}

const booksOf = (plan: ImportPlan) => plan.entriesToSave.map((e) => e.bookId);

type Cell = 'no column' | '' | 'Home' | 'Studio' | 'Business';

/** A one-row file of `format` on `accountName`. */
function oneRow(format: CsvFormat, cell: Cell, accountName = 'Biz') {
  const base = {
    bank: ['date,description,amount,account', `2026-08-10,x,-5.00,${accountName}`],
    'pre-v1': ['date,title,amount,account,paid', `2026-08-10,x,-5.00,${accountName},yes`],
    v1: ['date,title,amount,account,kind', `2026-08-10,x,-5.00,${accountName},standard`],
  }[format];
  const [header = '', row = ''] = base;
  return cell === 'no column' ? [header, row] : [`${header},book`, `${row},${cell}`];
}

describe('a bank file names no Book', () => {
  it('a bank row takes the default Book of its Account', () => {
    const plan = planFor(oneRow('bank', 'no column'));
    expect(plan.format).toBe('bank');
    expect(booksOf(plan)).toEqual([shop.id]);
  });

  it('an Account made by the import takes Home', () => {
    const plan = planFor(oneRow('bank', 'no column', 'Brand New'));
    expect(plan.accountsToCreate.map((a) => a.defaultBookId)).toEqual([null]);
    expect(booksOf(plan)).toEqual([home.id]);
  });

  it('an archived default Book is not used', () => {
    expect(booksOf(planFor(oneRow('bank', 'no column', 'Old')))).toEqual([home.id]);
  });

  it('each row of one file takes its own Account’s default Book', () => {
    const plan = planFor([
      'date,description,amount,account',
      '2026-08-10,a,-5.00,Biz',
      '2026-08-11,b,-5.00,Art',
      '2026-08-12,c,-5.00,Plain',
    ]);
    expect(booksOf(plan)).toEqual([shop.id, studio.id, home.id]);
  });
});

describe('Account changed in the Import Check: the new Account’s Book', () => {
  const change = (from: string, to: AccountId | 'new') => {
    const plan = planFor(oneRow('bank', 'no column', from));
    const key = plan.accountMappings[0]?.key ?? '';
    return applyImportEdits(plan, { accountMappings: { [key]: to } });
  };

  it('an Account with no default Book changed to a Shop Account takes Shop', () => {
    expect(booksOf(change('Plain', biz.id))).toEqual([shop.id]);
  });

  it('an unknown name mapped to a Shop Account takes Shop', () => {
    expect(booksOf(change('My Bank 1234', biz.id))).toEqual([shop.id]);
  });

  it('a Shop Account changed to a Studio Account takes Studio', () => {
    expect(booksOf(change('Biz', art.id))).toEqual([studio.id]);
  });

  it('a Shop Account changed to a new Account takes Home', () => {
    expect(booksOf(change('Biz', 'new'))).toEqual([home.id]);
  });
});

describe.each(['v1', 'pre-v1'] as const)('a %s file on a Shop Account keeps its Book', (format) => {
  it.each([
    ['no Book column', 'no column'],
    ['an empty Book cell', ''],
    ['"Home" written', 'Home'],
  ] as const)('%s gives Home', (_, cell) => {
    const plan = planFor(oneRow(format, cell));
    expect(plan.format).toBe(format);
    expect(booksOf(plan)).toEqual([home.id]);
  });

  it('"Studio" written gives Studio', () => {
    expect(booksOf(planFor(oneRow(format, 'Studio')))).toEqual([studio.id]);
  });
});

describe('v1 Transfer halves on Accounts with their own default Books', () => {
  it.each([
    ['no Book column', null],
    ['empty Book cells', ''],
    ['"Home" written', 'Home'],
  ] as const)('%s gives Home on both halves', (_, cell) => {
    const column = cell === null ? '' : ',book';
    const value = cell === null ? '' : `,${cell}`;
    const plan = planFor([
      `date,title,amount,account,kind,direction,pair_id${column}`,
      `2026-08-10,t,-5.00,Biz,transfer,outflow,p1${value}`,
      `2026-08-10,t,5.00,Art,transfer,inflow,p1${value}`,
    ]);
    expect(plan.format).toBe('v1');
    expect(plan.entriesToSave.map((e) => e.kind)).toEqual(['transfer', 'transfer']);
    expect(booksOf(plan)).toEqual([home.id, home.id]);
  });
});

describe('"Business" in the Book column', () => {
  const business = book('business', 'Business', { sortOrder: 2 });

  it('a v1 file means the Book of that name, not the first Business Book', () => {
    const plan = planFor(oneRow('v1', 'Business'), [home, shop, business]);
    expect(plan.format).toBe('v1');
    expect(booksOf(plan)).toEqual([business.id]);
  });

  it('a v1 file makes the Book when there is none of that name', () => {
    const plan = planFor(oneRow('v1', 'Business'), [home, shop]);
    expect(plan.booksToCreate.map((b) => b.name)).toEqual(['Business']);
    expect(booksOf(plan)).toEqual(plan.booksToCreate.map((b) => b.id));
  });

  it('an old file still means the first Business Book', () => {
    const plan = planFor(oneRow('pre-v1', 'Business'), [home, shop, business]);
    expect(plan.format).toBe('pre-v1');
    expect(booksOf(plan)).toEqual([shop.id]);
  });

  it('our own export brings each Entry back to its own Book', () => {
    const [imported] = planFor(oneRow('bank', 'no column', 'Plain')).entriesToSave;
    if (!imported) throw new Error('no Entry');
    const rows = [shop, business, shop, business].map((own, i) => ({
      entry: { ...imported, id: `e-${String(i)}` as Entry['id'], bookId: own.id },
      account: plain,
      category: null,
      subcategory: null,
      book: own,
    }));
    const plan = planFor(encodeEntriesCsv(rows).split(/\r?\n/), [home, shop, business]);
    expect(plan.format).toBe('v1');
    expect(plan.booksToCreate).toEqual([]);
    expect(plan.entriesToSave.map((e) => [e.id, e.bookId])).toEqual(
      rows.map((r) => [r.entry.id, r.book.id]),
    );
  });
});

describe('our own v1 export', () => {
  it('an exported Home Entry on a Shop Account comes back in Home', () => {
    const [imported] = planFor(oneRow('bank', 'no column', 'Plain')).entriesToSave;
    if (!imported) throw new Error('no Entry');
    const entry: Entry = { ...imported, bookId: home.id };
    const lines = encodeEntriesCsv([
      { entry, account: biz, category: null, subcategory: null, book: home },
    ]).split(/\r?\n/);
    expect(booksOf(planFor(lines))).toEqual([home.id]);
  });
});
