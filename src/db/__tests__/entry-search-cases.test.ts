// @vitest-environment node
/** Entries search, 02 §4.4 rule 15, at the db seam: one ledger, expected ids written by hand. */
import {
  type AccountId,
  buildCurrencyRegistry,
  buildDeleteBundle,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type CurrencyInfo,
  DEFAULT_MARKS,
  EMPTY_FILTER,
  type Entry,
  type EntryFilter,
  type EntryId,
  MAX_MINOR_UNITS,
  type MinorUnits,
  type NumberMarks,
  utcMillis,
} from '@/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { updateAccountStatement } from '../repositories/account-update-statement';
import { updateCategoryStatements } from '../repositories/categories-repository';
import type { FilterSqlContext } from '../repositories/entry-filter-sql';
import { currenciesInUse, listFilteredPage } from '../repositories/filtered-entries';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { migrate } from '../schema/migrate';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { entrySeed } from '../testing/seeds';

const made = buildCurrencyRegistry();
if (!made.ok) throw new Error('registry');
const info = (code: CurrencyCode): CurrencyInfo => {
  const found = made.value.find(code);
  if (!found.ok) throw new Error('currency');
  return found.value;
};

const account = (id: string, name: string, over = {}) =>
  testAccount({ id: id as AccountId, name, ...over });
const category = (id: string, name: string, over = {}) =>
  testCategory({ id: id as CategoryId, name, ...over });

const wallet = account('wal', 'Wallet', { last4: '4321' });
const oldBank = account('old', 'Sunrise Bank', { isClosed: true });
const renamed = account('ren', 'Oldname');
const vault = account('vlt', 'Vault');
const accounts = [wallet, oldBank, renamed, vault];

const food = category('food', 'Food');
const bakery = category('bak', 'Bakery', { parentId: food.id });
const travel = category('trv', 'Wanderlust', { isArchived: true });
const misc = category('misc', 'Misc');
const gadgets = category('gad', 'Gadgets');

function e(id: string, title: string, over: Partial<Entry> = {}): Entry {
  return testEntry({
    id: id as EntryId,
    title,
    accountId: wallet.id,
    categoryId: misc.id,
    amount: 777 as MinorUnits,
    occurredOn: '2024-06-15' as CivilDate,
    ...over,
  });
}
const at = (id: string, amount: number, currency = 'CAD', title = 'sum') =>
  e(id, title, { amount: amount as MinorUnits, currency: currency as CurrencyCode });
const on = (id: string, date: string, title = 'dated') =>
  e(id, title, { occurredOn: date as CivilDate });
const half = (id: string, over: Partial<Entry>) =>
  e(id, 'Shift', { kind: 'transfer', categoryId: null, transferGroup: 'tg1', ...over });

const entries: Entry[] = [
  // words
  e('w1', 'apple banana'),
  e('w2', 'apple'),
  e('w3', 'banana cherry'),
  e('w4', 'cherry'),
  e('w5', 'Portland ORANGE at&t'),
  e('w6', 'a|b pipe'),
  e('w7', 'salt and pepper or vinegar'),
  e('w8', 'salt pepper vinegar'),
  // places
  e('p1', 'Sourdough', { note: 'starter jar', categoryId: food.id, subcategoryId: bakery.id }),
  e('p2', 'Umbrella', { accountId: oldBank.id, categoryId: travel.id }),
  e('p3', 'Kettle', { accountId: renamed.id, categoryId: gadgets.id }),
  e('p4', '', { categoryId: null }),
  e('p5', 'Deletedthing'),
  e('p6', 'Keptthing'),
  half('tg1-out', { direction: 'outflow', accountId: wallet.id, note: 'monthly' }),
  half('tg1-in', { direction: 'inflow', accountId: vault.id }),
  // letters
  e('t1', 'Crème Brûlée'),
  e('t2', 'Jose\u0301 garage'),
  e('t3', 'বাজার খরচ'),
  e('t4', '超市购物'),
  e('t5', 'ΣΟΥΒΛΑΚΙ Οδοστρωμα'),
  e('t6', 'ПЯТЁРОЧКА'),
  e('t7', 'İSTANBUL Kebap'),
  e('t8', 'Straße'),
  e('t9', 'party 🎉 family 👨\u200d👩\u200d👧 wave 👋🏽'),
  e('t10', 'مقهى القاهرة'),
  e('t11', '50% off_deal back\\slash it\'s "quoted" (x) [y] *star? ;--'),
  e('t12', '500 off deal backslash its quoted x y star'),
  // amounts
  at('a1200', 1200),
  at('a1205', 1205),
  at('a1250', 1250),
  at('a1259', 1259),
  at('a1299', 1299),
  at('a12500', 12500),
  at('a11250', 11250),
  at('a120000', 120000),
  at('big', 125050),
  at('million', 100000000),
  at('a50', 50),
  at('a0', 0),
  at('max', MAX_MINOR_UNITS),
  at('yen12', 12, 'JPY'),
  at('yen1250', 1250, 'JPY'),
  at('bhd', 12000, 'BHD'),
  at('bhd5', 12505, 'BHD'),
  e('room', 'Room 4077'),
  at('a4077', 407700),
  // dates
  on('d0310', '2026-03-10'),
  on('d0905', '2026-09-05'),
  on('y23a', '2023-01-01'),
  on('y23z', '2023-12-31'),
  on('y22z', '2022-12-31'),
  on('leap', '2028-02-29'),
  on('y1000', '1000-01-01'),
  on('y9999', '9999-12-31'),
  e('n2031', 'model 2031'),
  at('a2031', 203100),
  on('y2031', '2031-07-07'),
  e('iso', 'ref 2026-03-10'),
  e('feb', 'february 30 2026 voucher'),
];

let client: DbClient;
let currencies: CurrencyCode[];

beforeAll(async () => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...accounts.map((a) => accountStatement(a)),
    ...categorySeed([food, bakery, travel, misc, gadgets]),
    ...entrySeed(entries),
  ]);
  await client.transaction([
    updateAccountStatement({ ...renamed, name: 'Newname' }, utcMillis(2000)),
    ...updateCategoryStatements({ ...gadgets, name: 'Appliances' }, utcMillis(2000)),
  ]);
  const gone = entries.find((x) => x.id === 'p5');
  if (gone === undefined) throw new Error('seed');
  await client.transaction(
    deleteBundleStatements(
      buildDeleteBundle(
        [{ type: 'entry', entry: gone, categoryName: 'Misc' }],
        utcMillis(5000),
        'g',
      ),
    ),
  );
  currencies = await currenciesInUse(client);
});
afterAll(async () => {
  await client.close();
});

async function find(
  search: string,
  marks: NumberMarks = DEFAULT_MARKS,
  over: Partial<EntryFilter> = {},
): Promise<string[]> {
  const ctx: FilterSqlContext = {
    scope: { kind: 'all' },
    budgets: [],
    info,
    currencies,
    marks,
  };
  const ids: string[] = [];
  let cursor = null as Awaited<ReturnType<typeof listFilteredPage>>['next'];
  do {
    const page = await listFilteredPage(client, { ...EMPTY_FILTER, ...over, search }, ctx, cursor);
    ids.push(...page.entries.map((x) => x.id));
    cursor = page.next;
  } while (cursor !== null);
  return ids.sort();
}

type Case = [name: string, typed: string, ids: string[]];
const run = (cases: Case[], marks: NumberMarks = DEFAULT_MARKS) => {
  it.each(cases)('%s', async (_name, typed, ids) => {
    expect(await find(typed, marks)).toEqual([...ids].sort());
  });
};
const all = () => entries.map((x) => x.id as string).filter((id) => id !== 'p5');
const transfer = ['tg1-out', 'tg1-in'];

describe('words and operators', () => {
  run([
    ['space needs all words', 'apple banana', ['w1']],
    ['&& needs all words', 'apple && banana', ['w1']],
    ['AND needs all words', 'apple AND banana', ['w1']],
    ['&& without spaces', 'apple&&banana', ['w1']],
    ['|| takes either', 'apple || cherry', ['w1', 'w2', 'w3', 'w4']],
    ['OR takes either', 'apple OR cherry', ['w1', 'w2', 'w3', 'w4']],
    ['two OR groups', 'apple OR cherry banana || zzz', ['w1', 'w3']],
    ['OR groups with AND between', 'apple || cherry && banana || portland', ['w1', 'w3']],
    ['operator at the start and end', 'AND apple OR', ['w1', 'w2']],
    ['&& at the start, || at the end', '&& apple ||', ['w1', 'w2']],
    ['AND twice', 'apple AND AND banana', ['w1']],
    ['OR twice', 'apple OR OR cherry', ['w1', 'w2', 'w3', 'w4']],
    ['lower-case and is a word', 'salt and', ['w7']],
    ['lower-case or is a word', 'vinegar or', ['w7']],
    ['And is a word', 'salt And', ['w7']],
    ['Or is a word', 'pepper Or', ['w7']],
    ['OR inside a word', 'Portland', ['w5']],
    ['ORANGE stays one word', 'ORANGE', ['w5']],
    ['one & stays in the word', 'at&t', ['w5']],
    ['one | stays in the word', 'a|b', ['w6']],
  ]);
  it.each(['AND', 'OR', '&&', '||', ' && OR || AND ', '', '   '])(
    'only operators %j narrows nothing',
    async (typed) => {
      expect(await find(typed)).toEqual(all().sort());
    },
  );
  it('two different operators in a row keep the Entry that has both words', async () => {
    for (const typed of ['apple && OR banana', 'apple OR AND banana']) {
      const ids = await find(typed);
      expect(ids).toContain('w1');
      expect(ids).not.toContain('w4');
    }
  });
});

describe('the 20 terms', () => {
  const filler = (n: number) => Array.from({ length: n }, () => 'apple').join(' ');
  run([
    ['word 20 counts', `${filler(19)} banana`, ['w1']],
    ['word 21 does not', `${filler(19)} banana zzz`, ['w1']],
    ['a date phrase counts once', `march 10 2026 ${'dated '.repeat(19)}zzz`, ['d0310']],
    ['a date phrase leaves 19 places', `march 10 2026 ${'dated '.repeat(18)}zzz`, []],
    ['words in an OR count too', `${'apple || '.repeat(20)}apple zzz`, ['w1', 'w2']],
  ]);
});

describe('where the words are looked for', () => {
  run([
    ['title', 'sourdough', ['p1']],
    ['note', 'starter', ['p1']],
    ['Category', 'food', ['p1']],
    ['Subcategory', 'bakery', ['p1']],
    ['all five places at once', 'sourdough jar wallet food bakery', ['p1']],
    ['one absent word drops the Entry', 'sourdough jar wallet food bakery zzz', []],
    ['last four digits of an Account', '4321', []],
    ['Transfer through the other Account', 'vault', transfer],
    ['words over both halves', 'vault wallet', transfer],
    ['note of one half, Account of the other', 'monthly vault', transfer],
    ['renamed Account: new name', 'newname', ['p3']],
    ['renamed Account: old name', 'oldname', []],
    ['renamed Category: new name', 'appliances', ['p3']],
    ['renamed Category: old name', 'gadgets', []],
    ['closed Account', 'sunrise', ['p2']],
    ['archived Category', 'wanderlust', ['p2']],
    ['deleted Entry', 'deletedthing', []],
    ['its neighbour stays', 'keptthing', ['p6']],
  ]);
  it('an Entry with no title, note or Category is found by its Account and date', async () => {
    expect(await find('wallet june 15 2024')).toContain('p4');
    expect(await find('misc june 15 2024')).not.toContain('p4');
  });
});

describe('letters', () => {
  run([
    ['plain letters find accents', 'creme brulee', ['t1']],
    ['upper case with accents', 'CRÈME BRÛLÉE', ['t1']],
    ['composed typed, decomposed stored', 'josé', ['t2']],
    ['decomposed typed, composed stored', 'cre\u0300me', ['t1']],
    ['Bangla', 'বাজার', ['t3']],
    ['Chinese', '超市', ['t4']],
    ['Greek lower case', 'σουβλακι', ['t5']],
    ['Cyrillic lower case', 'пятёрочка', ['t6']],
    ['Turkish dotted I', 'istanbul', ['t7']],
    ['sharp s', 'STRAẞE', ['t8']],
    ['emoji', '🎉', ['t9']],
    ['joined emoji', '👨\u200d👩\u200d👧', ['t9']],
    ['emoji with skin tone', '👋🏽', ['t9']],
    ['right-to-left text', 'القاهرة', ['t10']],
    ['percent', '50%', ['t11']],
    ['percent alone', '%', ['t11']],
    ['underscore', 'off_deal', ['t11']],
    ['underscore alone', '_', ['t11']],
    ['backslash', 'back\\slash', ['t11']],
    ['single quote', "it's", ['t11']],
    ['double quote', '"quoted"', ['t11']],
    ['round brackets', '(x)', ['t11']],
    ['square brackets', '[y]', ['t11']],
    ['star and question mark', '*star?', ['t11']],
    ['SQL comment signs', ';--', ['t11']],
  ]);
});

describe('spaces, invisible signs and odd lengths', () => {
  run([
    ['tab between words', 'apple\tbanana', ['w1']],
    ['line break between words', 'apple\r\nbanana', ['w1']],
    ['no-break space between words', 'apple\u00a0banana', ['w1']],
    ['several spaces round words', '   apple    banana  ', ['w1']],
    ['one letter', 'ß', ['t8']],
    ['a very long word', 'x'.repeat(10000), []],
    ['a long text of many words', 'apple '.repeat(2000), ['w1', 'w2']],
  ]);
});

describe('amounts', () => {
  const twelve = ['a1200', 'a1205', 'a1250', 'a1259', 'a1299', 'yen12', 'bhd', 'bhd5'];
  run([
    ['whole number', '12', twelve],
    ['with the mark and no decimals', '12.', twelve],
    ['one decimal', '12.5', ['a1250', 'a1259', 'bhd5']],
    ['two decimals', '12.50', ['a1250', 'bhd5']],
    ['three decimals: only a 3 decimal currency', '12.505', ['bhd5']],
    ['thousands mark', '1,250.50', ['big']],
    ['without the thousands mark', '1250.50', ['big']],
    ['two thousands marks', '1,000,000', ['million']],
    ['currency sign', '$12.50', ['a1250', 'bhd5']],
    ['minus', '-12.50', ['a1250', 'bhd5']],
    ['real minus and sign', '\u2212$12.50', ['a1250', 'bhd5']],
    ['real minus, joiner and sign, as shown', '\u2212\u2060$12.50', ['a1250', 'bhd5']],
    ['below one', '0.5', ['a50']],
    ['zero with decimals', '0.00', ['a0']],
    ['leading zeros', '012.50', ['a1250', 'bhd5']],
    ['the largest amount', '90071992547409.91', ['max']],
    ['one past the largest', '90071992547409.92', []],
    ['far past the largest', '9'.repeat(40), []],
    ['digits in a name and as an amount', '4077', ['room', 'a4077']],
    ['never the middle of a stored number', '250', []],
  ]);
  describe('comma decimal, point thousands', () => {
    run(
      [
        ['comma decimal', '12,50', ['a1250', 'bhd5']],
        ['point thousands', '1.250,50', ['big']],
        ['a point is no decimal mark', '12.50', []],
      ],
      { decimal: ',', thousands: '.' },
    );
  });
  describe('apostrophe thousands', () => {
    run([['apostrophe mark', "1'250.50", ['big']]], { decimal: '.', thousands: "'" });
  });
});

describe('dates', () => {
  run([
    ['full month', 'march 10 2026', ['d0310']],
    ['short month with comma', 'Mar 10, 2026', ['d0310']],
    ['upper case', 'MARCH 10 2026', ['d0310']],
    ['sept', 'sept 5 2026', ['d0905']],
    ['September', 'September 5 2026', ['d0905']],
    ['a year, first and last day', '2023', ['y23a', 'y23z']],
    ['the first year', '1000', ['y1000']],
    ['the last year', '9999', ['y9999']],
    ['29 February in a leap year', 'february 29 2028', ['leap']],
    ['29 February in a common year', 'february 29 2027', []],
    ['a date that does not exist stays words', 'february 30 2026', ['feb']],
    ['a month without a day stays words', 'february 2026', ['feb']],
    ['a day out of range stays words', 'march 32 2026', []],
    ['year, amount and word at once', '2031', ['n2031', 'a2031', 'y2031']],
    ['ISO date, also as text', '2026-03-10', ['d0310', 'iso']],
    ['date with a word', 'march 10 2026 dated', ['d0310']],
    ['date with a wrong word', 'march 10 2026 apple', []],
    ['date OR word', 'march 10 2026 || cherry', ['d0310', 'w3', 'w4']],
    ['word OR date', 'cherry OR Sep 5, 2026', ['d0905', 'w3', 'w4']],
  ]);
  const months = [
    'january',
    'february',
    'march',
    'april',
    'may',
    'june',
    'july',
    'august',
    'september',
    'october',
    'november',
    'december',
  ];
  it.each(months.map((m, i) => [m, i + 1] as const))(
    '%s, long and short, in any case',
    async (month, number) => {
      const expected = entries
        .filter((x) => x.occurredOn === `2024-${String(number).padStart(2, '0')}-15`)
        .map((x) => x.id as string)
        .filter((id) => id !== 'p5');
      const want = number === 6 ? expected.sort() : [];
      for (const word of [month, month.slice(0, 3), month.toUpperCase()]) {
        const ids = await find(`${word} 15 2024`);
        // A Transfer half is dated too: every seeded 15 June row is in `expected`.
        expect(ids).toEqual(want);
      }
    },
  );
});
