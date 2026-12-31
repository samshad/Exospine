// @vitest-environment node
/**
 * Entries search, 02 §4.4 rule 15: a generated ledger and generated searches, checked against a
 * simple reading of the rule written here. The searches are built as groups of words (never parsed
 * back), so the check calls nothing of the app's search. Stress runs: SEARCH_SEED, SEARCH_ENTRIES
 * and SEARCH_SEARCHES.
 */
import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  currencyLookup,
  DEFAULT_MARKS,
  EMPTY_FILTER,
  type Entry,
  type EntryId,
  type MinorUnits,
  registryWithFallback,
} from '@/domain';
import { forAll, type Random } from '@/test/property';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import type { FilterSqlContext } from '../repositories/entry-filter-sql';
import { currenciesInUse, listFilteredPage } from '../repositories/filtered-entries';
import { migrate } from '../schema/migrate';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { entrySeed } from '../testing/seeds';

const SEED = Number(process.env.SEARCH_SEED ?? 20261230);
const ENTRIES = Number(process.env.SEARCH_ENTRIES ?? 600);
const SEARCHES = Number(process.env.SEARCH_SEARCHES ?? 200);

const info = currencyLookup(registryWithFallback([]));
const DIGITS: Record<string, number> = { CAD: 2, JPY: 0, BHD: 3 };

// No month names, no Greek, and none of the other shapes that are open questions.
const WORDS = [
  'apple',
  'bakery',
  'Crème',
  'Jose\u0301',
  'Brûlée',
  'über',
  'пятёрочка',
  '超市购物',
  'مقهى',
  '🎉',
  'at&t',
  'a|b',
  '50%',
  'off_deal',
  'back\\slash',
  "it's",
  '(x)',
  'orange',
  'portland',
  'sourdough',
  'kettle',
  'umbrella',
  'lantern',
  'harbour',
  'velvet',
  'copper',
  'maple',
  'quartz',
  'ribbon',
  'saddle',
  'tundra',
  'walnut',
];
const OTHER_WORDS = ['zzyzx', 'kumquat', 'gazebo', 'qqq'];
const CODES = new Set(Intl.supportedValuesOf('currency'));

interface Ledger {
  readonly entries: Entry[];
  readonly accounts: ReturnType<typeof testAccount>[];
  readonly categories: ReturnType<typeof testCategory>[];
}

type Term = { readonly typed: string } & (
  | { readonly kind: 'word' }
  | { readonly kind: 'amount'; readonly whole: string; readonly frac: string }
  | { readonly kind: 'date'; readonly iso: string }
);
interface Search {
  readonly text: string;
  /** All groups must hold; one term of a group is enough. */
  readonly groups: readonly (readonly Term[])[];
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const pad = (n: number, width: number) => String(n).padStart(width, '0');
const many = <T>(n: number, make: (i: number) => T): T[] =>
  Array.from({ length: n }, (_, i) => make(i));
const oneIn = (random: Random, n: number) => random.int(1, n) === 1;

function phrase(random: Random, max: number): string {
  return many(random.int(0, max), () => random.pick(WORDS)).join(' ');
}

function ledger(random: Random): Ledger {
  const accounts = [
    ['a1', 'Wallet', 'CAD'],
    ['a2', 'Épargne Vault', 'CAD'],
    ['a3', 'Yen Purse', 'JPY'],
    ['a4', 'Dinar Box', 'BHD'],
  ].map(([id = '', name = '', currency = '']) =>
    testAccount({ id: id as AccountId, name, currency: currency as CurrencyCode }),
  );
  const parents = ['Groceries', 'Travel', 'Fun', 'Заметки'].map((name, i) =>
    testCategory({ id: `c${String(i)}` as CategoryId, name }),
  );
  const children = ['Fruit', 'Hotels', 'Cinéma'].map((name, i) =>
    testCategory({ id: `s${String(i)}` as CategoryId, name, parentId: parents[i]?.id ?? null }),
  );

  const dates = many(
    40,
    () =>
      `${String(random.int(2023, 2028))}-${pad(random.int(1, 12), 2)}-${pad(random.int(1, 28), 2)}`,
  );
  const wholes = [0, 1, 5, 12, 120, 125, 1250, 99999, 2026, 2031, 4077];
  const amount = (digits: number) =>
    (random.pick(wholes) * 10 ** digits +
      (digits === 0 ? 0 : random.pick([0, 5, 25, 50, 99]) * 10 ** (digits - 2))) as MinorUnits;

  const entries: Entry[] = [];
  const add = (over: Partial<Entry>) => {
    const id = `e${pad(entries.length, 5)}` as EntryId;
    entries.push(testEntry({ id, ...over }));
  };
  while (entries.length < ENTRIES) {
    const account = random.pick(accounts);
    const shared = {
      currency: account.currency,
      amount: amount(DIGITS[account.currency] ?? 2),
      occurredOn: random.pick(dates) as CivilDate,
      title: phrase(random, 3),
      note: oneIn(random, 3) ? phrase(random, 2) : '',
    };
    if (oneIn(random, 12)) {
      // A Transfer has one currency and amount, so it runs between the two CAD Accounts.
      const [from, to] = random.bool() ? [accounts[0], accounts[1]] : [accounts[1], accounts[0]];
      if (from === undefined || to === undefined) throw new Error('accounts');
      const half = {
        ...shared,
        kind: 'transfer' as const,
        categoryId: null,
        transferGroup: `g${String(entries.length)}`,
        currency: from.currency,
        amount: amount(2),
      };
      add({ ...half, accountId: from.id, direction: 'outflow' });
      add({
        ...half,
        accountId: to.id,
        direction: 'inflow',
        note: oneIn(random, 4) ? phrase(random, 2) : '',
      });
    } else {
      const categoryId = oneIn(random, 10) ? null : random.pick(parents).id;
      const child = children.find((c) => c.parentId === categoryId);
      add({
        ...shared,
        accountId: account.id,
        categoryId,
        subcategoryId: child !== undefined && random.bool() ? child.id : null,
        direction: oneIn(random, 4) ? 'inflow' : 'outflow',
      });
    }
  }
  return { entries, accounts, categories: [...parents, ...children] };
}

/** The pieces of one Entry that a search looks at; a Transfer half also shows its partner. */
function views(book: Ledger) {
  const accounts = new Map(book.accounts.map((a) => [a.id, a.name]));
  const categories = new Map(book.categories.map((c) => [c.id, c.name]));
  return book.entries.map((entry) => {
    const rows =
      entry.transferGroup === null
        ? [entry]
        : book.entries.filter((x) => x.transferGroup === entry.transferGroup);
    return {
      id: String(entry.id),
      rows,
      texts: rows.flatMap((r) =>
        [
          r.title,
          r.note,
          r.accountId === null ? undefined : accounts.get(r.accountId),
          r.categoryId === null ? undefined : categories.get(r.categoryId),
          r.subcategoryId === null ? undefined : categories.get(r.subcategoryId),
        ].map((s) => fold(s ?? '')),
      ),
    };
  });
}
type View = ReturnType<typeof views>[number];

function holds(view: View, term: Term): boolean {
  if (view.texts.some((t) => t.includes(fold(term.typed)))) return true;
  if (term.kind === 'date') return view.rows.some((r) => r.occurredOn === term.iso);
  if (term.kind !== 'amount') return false;
  // A bare four digit number is also a year.
  const year = /^[1-9]\d{3}$/.test(term.typed) ? `${term.typed}-` : null;
  return view.rows.some((r) => {
    if (year !== null && r.occurredOn.startsWith(year)) return true;
    const digits = DIGITS[r.currency] ?? 2;
    const scale = 10 ** digits;
    const whole = String(Math.floor(r.amount / scale));
    const frac = digits === 0 ? '' : pad(r.amount % scale, digits);
    return whole === term.whole && frac.startsWith(term.frac);
  });
}

function casing(random: Random, word: string): string {
  let typed = word;
  if (oneIn(random, 3)) typed = typed.normalize('NFD').replace(/\p{M}/gu, '');
  else if (oneIn(random, 4)) typed = typed.normalize(random.bool() ? 'NFC' : 'NFD');
  if (oneIn(random, 3)) typed = typed.toUpperCase();
  // Upper-case AND and OR are operators, not words.
  return typed === 'AND' || typed === 'OR' ? typed.toLowerCase() : typed;
}

function wordTerm(random: Random, view: View): Term {
  const found = view.texts.flatMap((t) => t.split(' ')).filter((w) => w !== '');
  let word = found.length === 0 || oneIn(random, 8) ? random.pick(WORDS) : random.pick(found);
  // Part of a word, taken by code points so no emoji is cut in two.
  const signs = Array.from(word);
  if (signs.length > 4 && oneIn(random, 4)) {
    const start = random.int(0, signs.length - 3);
    word = signs.slice(start, start + random.int(3, signs.length - start)).join('');
  }
  if (oneIn(random, 12)) word = random.pick(OTHER_WORDS);
  else if (oneIn(random, 10)) word = `${word}q`;
  // A number and a currency code are also read as one amount, and beside OR that amount is one side
  // (reading rules 3 and 5, pinned in entry-search-shown-text.test.ts). The check here knows no
  // codes, so a cut-out word that is one ("ern", "all", "cop") gets a letter more.
  if (CODES.has(fold(word).toUpperCase())) word = `${word}q`;
  return { kind: 'word', typed: casing(random, word) };
}

function amountTerm(random: Random, view: View, ledgerText: string): Term {
  const row = random.pick(view.rows);
  const digits = DIGITS[row.currency] ?? 2;
  // A near miss is one smallest unit away.
  const minor = row.amount + (oneIn(random, 5) ? 1 : 0);
  const whole = String(Math.floor(minor / 10 ** digits));
  const all = digits === 0 ? '' : pad(minor % 10 ** digits, digits);
  const frac = all.slice(0, random.int(0, all.length));
  let typed = frac === '' ? whole : `${whole}.${frac}`;
  if (whole.length > 3 && oneIn(random, 3)) {
    typed = `${whole.slice(0, -3)},${whole.slice(-3)}${typed.slice(whole.length)}`;
  }
  // A sign only where the digits cannot be a year, and are not also written in some text.
  if (whole.length !== 4 && !ledgerText.includes(whole) && oneIn(random, 4)) {
    typed = `${random.pick(['$', '-', '\u2212$'])}${typed}`;
  }
  return { kind: 'amount', typed, whole, frac };
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function dateTerm(random: Random, view: View): Term {
  const on = random.pick(view.rows).occurredOn;
  const year = Number(on.slice(0, 4));
  const month = Number(on.slice(5, 7));
  // A near miss is the next day. Stored days stop at 28, so from there it goes back: every date
  // written here exists.
  const stored = Number(on.slice(8));
  const day = oneIn(random, 5) ? stored + (stored < 28 ? 1 : -1) : stored;
  const iso = `${String(year)}-${pad(month, 2)}-${pad(day, 2)}`;
  if (oneIn(random, 4)) return { kind: 'date', typed: iso, iso };
  const name = MONTHS[month - 1] ?? '';
  const written = random.pick([name, name.slice(0, 3), name.toUpperCase(), name.toLowerCase()]);
  const comma = random.bool() ? ',' : '';
  return { kind: 'date', typed: `${written} ${String(day)}${comma} ${String(year)}`, iso };
}

function searches(random: Random, book: Ledger): Search[] {
  const all = views(book);
  const ledgerText = all.flatMap((v) => v.texts).join(' ');
  return many(SEARCHES, () => {
    // Most terms come from one Entry, so that a fair share of the searches finds something.
    const aim = random.pick(all);
    const term = (): Term => {
      const view = oneIn(random, 10) ? random.pick(all) : aim;
      const roll = random.int(1, 10);
      if (roll <= 6) return wordTerm(random, view);
      if (roll <= 8) return amountTerm(random, view, ledgerText);
      if (roll === 9) return dateTerm(random, view);
      const whole = random.pick(view.rows).occurredOn.slice(0, 4);
      return { kind: 'amount', typed: whole, whole, frac: '' };
    };
    const groups = many(random.int(1, 3), () => many(oneIn(random, 4) ? 2 : 1, term));
    let text = '';
    groups.forEach((group, i) => {
      if (i > 0) text += random.pick([' ', ' ', ' && ', ' AND ']);
      text += group[0]?.typed ?? '';
      for (const other of group.slice(1)) text += `${random.pick([' || ', ' OR '])}${other.typed}`;
    });
    return { text, groups };
  });
}

let client: DbClient;
let currencies: CurrencyCode[];
let shown: View[];
let asked: Search[];

beforeAll(async () => {
  let book: Ledger = { entries: [], accounts: [], categories: [] };
  forAll(SEED, 1, (random) => {
    book = ledger(random);
    asked = searches(random, book);
  });
  shown = views(book);
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...book.accounts.map((a) => accountStatement(a)),
    ...categorySeed(book.categories),
    ...entrySeed(book.entries),
  ]);
  currencies = await currenciesInUse(client);
}, 60_000);
afterAll(async () => {
  await client.close();
});

async function find(search: string): Promise<string[]> {
  const ctx: FilterSqlContext = {
    scope: { kind: 'all' },
    budgets: [],
    info,
    currencies,
    marks: DEFAULT_MARKS,
  };
  const ids: string[] = [];
  let cursor = null as Awaited<ReturnType<typeof listFilteredPage>>['next'];
  do {
    const page = await listFilteredPage(client, { ...EMPTY_FILTER, search }, ctx, cursor);
    ids.push(...page.entries.map((x) => x.id));
    cursor = page.next;
  } while (cursor !== null);
  return ids.sort();
}

describe('generated searches', () => {
  it(`find what the rule finds (seed ${String(SEED)})`, async () => {
    const wrong: object[] = [];
    let some = 0;
    let none = 0;
    for (const [n, search] of asked.entries()) {
      const expected = shown
        .filter((v) => search.groups.every((g) => g.some((t) => holds(v, t))))
        .map((v) => v.id)
        .sort();
      const got = await find(search.text);
      if (expected.length === 0) none += 1;
      else some += 1;
      const missing = expected.filter((id) => !got.includes(id));
      const extra = got.filter((id) => !expected.includes(id));
      if (missing.length > 0 || extra.length > 0 || got.length !== expected.length) {
        wrong.push({
          n,
          text: search.text,
          missing: missing.slice(0, 5),
          extra: extra.slice(0, 5),
        });
      }
    }
    expect(wrong.slice(0, 5), `seed ${String(SEED)}, ${String(wrong.length)} wrong`).toEqual([]);
    expect(some / asked.length).toBeGreaterThan(0.3);
    expect(none / asked.length).toBeGreaterThan(0.15);
  }, 60_000);
});
