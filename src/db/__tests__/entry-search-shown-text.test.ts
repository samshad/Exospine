// @vitest-environment node
/**
 * Entries search, 02 §4.4 rule 15: text as the app or another page shows it finds its Entry.
 * Amounts follow the number format (03 §2.7.2: "1 234,56", Symbol position "After") and may carry
 * their currency code; characters nobody sees do not count. The separate words still find what they
 * found without these readings.
 */
import {
  type AccountId,
  type CurrencyCode,
  currencyLookup,
  DEFAULT_MARKS,
  EMPTY_FILTER,
  type EntryId,
  type MinorUnits,
  type NumberMarks,
  registryWithFallback,
} from '@/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { currenciesInUse, listFilteredPage } from '../repositories/filtered-entries';
import { migrate } from '../schema/migrate';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { entrySeed } from '../testing/seeds';

const info = currencyLookup(
  registryWithFallback([
    { code: 'PTS', name: 'Points', symbol: 'pt', exponent: 2 },
    { code: 'QUE', name: 'Quests', symbol: 'q', exponent: 2 },
  ]),
);
const e = (id: string, title: string, amount = 777, currency = 'CAD', over = {}) =>
  testEntry({
    id: id as EntryId,
    title,
    amount: amount as MinorUnits,
    currency: currency as CurrencyCode,
    ...over,
  });
const hiddenAccount = testAccount({ id: 'hid' as AccountId, name: 'Sav\u200bings' });

let client: DbClient;
let currencies: CurrencyCode[];
beforeAll(async () => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    accountStatement(hiddenAccount),
    ...entrySeed([
      // groups joined by a space
      e('thousand', 'rent', 125050),
      e('thousand-near', 'rent', 125051),
      e('million', 'house', 1025050000),
      // what wrong groups would give: 125,50 and 12 505,00 and 1 025 050 000,00
      e('wrong-two', 'rent', 12550),
      e('wrong-four', 'rent', 1250500),
      e('wrong-first', 'house', 102505000000),
      e('words', 'box 1', 25050),
      e('part', 'other', 25050),
      e('table', 'table 1 250'),
      e('table-only', 'table'),
      // sign and code after the number
      e('twelve', 'lunch', 1250),
      e('twelve-near', 'lunch', 1251),
      e('twelve-usd', 'lunch', 1250, 'USD'),
      e('thousand-usd', 'rent', 125050, 'USD'),
      e('yen', 'ramen', 1250, 'JPY'),
      e('dinar', 'dates', 12505, 'BHD'),
      e('krona', 'bus', 2500, 'SEK'),
      e('points', 'reward', 2500, 'PTS'),
      e('quests', 'badge', 3300, 'QUE'),
      e('trip', 'cad trip', 9900, 'USD'),
      e('trip-cad', 'cad trip', 9900),
      // characters nobody sees
      e('coffee', 'coffee beans'),
      e('hidden', 'gar\u200bden\u00ad chair'),
      e('hidden-note', 'plain', 777, 'CAD', { note: 'war\u2060ranty' }),
      e('hidden-account', 'interest', 777, 'CAD', { accountId: hiddenAccount.id }),
    ]),
  ]);
  currencies = await currenciesInUse(client);
});
afterAll(async () => {
  await client.close();
});

async function find(search: string, marks: NumberMarks): Promise<string[]> {
  const page = await listFilteredPage(
    client,
    { ...EMPTY_FILTER, search },
    { scope: { kind: 'all' }, budgets: [], info, currencies, marks },
    null,
  );
  return page.entries.map((x) => x.id as string).sort();
}

type Case = [name: string, typed: string, ids: string[]];
const run = (marks: NumberMarks, cases: Case[]) => {
  it.each(cases)('%s: %j', async (_name, typed, ids) => {
    expect(await find(typed, marks)).toEqual([...ids].sort());
  });
};

const SPACE: NumberMarks = { decimal: ',', thousands: ' ' };
const COMMA: NumberMarks = { decimal: ',', thousands: '.' };
const THOUSANDS = ['thousand', 'thousand-usd'];

describe('an amount in the format "1 234,56"', () => {
  // "words" is found too: "1" is in its title and 250,50 is its amount.
  run(SPACE, [
    ['a space', '1 250,50', [...THOUSANDS, 'words']],
    ['a no-break space', '1\u00a0250,50', [...THOUSANDS, 'words']],
    ['a narrow no-break space', '1\u202f250,50', [...THOUSANDS, 'words']],
    ['two groups', '10 250 500,00', ['million']],
    ['no decimals yet', 'rent 1 250', [...THOUSANDS, 'thousand-near']],
    ['a word before it', 'rent 1 250,50', THOUSANDS],
    ['the sign after it', 'rent 1 250,50 $', THOUSANDS],
    ['no mark at all', '1250,50', THOUSANDS],
    ['on one side of OR', 'coffee OR 1 250,50', ['coffee', ...THOUSANDS, 'words']],
    ['starting at word 20', `${'rent '.repeat(19)}1 250,50`, THOUSANDS],
  ]);
});

describe('digits that are no such amount', () => {
  run(SPACE, [
    ['a last group of two', 'rent 1 25,50', []],
    ['a last group of two, no decimals', 'rent 1 25', []],
    ['a last group of four', 'rent 1 2505', []],
    ['a first group of four', '1025 050 000', []],
    ['the words of a title', 'table 1 250', ['table']],
  ]);
  describe('comma thousands', () => {
    run(DEFAULT_MARKS, [['a space parts words', 'rent 1 250.50', []]]);
  });
  describe('point thousands', () => {
    run(COMMA, [
      ['a space parts words', 'rent 1 250,50', []],
      ['the point still groups', 'rent 1.250,50', THOUSANDS],
    ]);
  });
});

describe('an amount with the sign after it', () => {
  // 12.50 is also the start of 12.505.
  const twelve = ['twelve', 'twelve-usd', 'dinar'];
  run(DEFAULT_MARKS, [
    ['before it', '$12.50', twelve],
    ['joined', '12.50$', twelve],
    ['after a space', '12.50 $', twelve],
    ['after a no-break space', '12.50\u00a0$', twelve],
    ['with a minus', '\u221212.50\u00a0$', twelve],
    ['with a word', 'lunch 12.50 $', ['twelve', 'twelve-usd']],
    ['another amount', '12.52 $', []],
    ['a sign of one letter stays a word', '33.00 q', []],
    ['a sign of one letter before its code', '33.00 q QUE', ['quests']],
  ]);
  describe('comma decimal', () => {
    run(COMMA, [
      ['euro after a space', '12,50 €', twelve],
      ['euro joined', '12,50€', twelve],
      ['a sign made of letters', 'bus 25,00 kr', ['krona']],
    ]);
  });
});

describe('an amount with the currency code after it', () => {
  run(DEFAULT_MARKS, [
    ['only that currency', '12.50 CAD', ['twelve']],
    ['the same amount elsewhere', '12.50 USD', ['twelve-usd']],
    ['small letters', '12.50 cad', ['twelve']],
    ['a no-break space', '12.50\u00a0CAD', ['twelve']],
    ['sign and code, as the app shows it', '$12.50\u00a0CAD', ['twelve']],
    ['minus, sign and code', '\u2212\u2060$12.50\u00a0CAD', ['twelve']],
    ['thousands mark', '$1,250.50 USD', ['thousand-usd']],
    ['a word before it', 'lunch 12.50 CAD', ['twelve']],
    ['no decimals', '1,250 JPY', ['yen']],
    ['three decimals', '12.505 BHD', ['dinar']],
    ['a sign made of letters', 'kr25.00 SEK', ['krona']],
    ['an own currency', '25.00 PTS', ['points']],
    ['an amount the currency does not have', '12.51 USD', []],
    ['on one side of OR', 'coffee OR 12.50 CAD', ['coffee', 'twelve']],
  ]);
  describe('space thousands', () => {
    run(SPACE, [
      ['sign and code', '\u22121 250,50\u00a0$\u00a0CAD', ['thousand']],
      ['code alone', '1 250,50 USD', ['thousand-usd']],
    ]);
  });
});

describe('a currency code as a word', () => {
  run(DEFAULT_MARKS, [
    ['alone', 'cad', ['trip', 'trip-cad']],
    ['before another word', 'cad trip', ['trip', 'trip-cad']],
    // By its words: "cad" is in the title, and 99.00 is the amount in either currency.
    ['after an amount', '99.00 cad', ['trip', 'trip-cad']],
    // The amount with its code is one side of OR, so every "coffee" is found, at any amount.
    ['after an amount, before OR', '99.00 cad OR coffee', ['coffee', 'trip', 'trip-cad']],
    ['another code', '99.00 usd', ['trip']],
    ['no code at all', '12.50 lunch', ['twelve', 'twelve-usd']],
    ['an unknown code', '12.50 qqq', []],
  ]);
});

describe('characters nobody sees', () => {
  run(DEFAULT_MARKS, [
    ['none', 'coffee', ['coffee']],
    ['a zero-width space', 'cof\u200bfee', ['coffee']],
    ['a left-to-right mark', '\u200ecoffee', ['coffee']],
    ['a right-to-left mark', 'coffee\u200f beans', ['coffee']],
    ['a soft hyphen', 'cof\u00adfee', ['coffee']],
    ['a byte order mark first', '\ufeffcoffee', ['coffee']],
    ['round an amount', '\u200e$12.50\u200e\u00a0CAD', ['twelve']],
    ['in a stored title', 'garden chair', ['hidden']],
    ['in a stored note', 'warranty', ['hidden-note']],
    ['in an Account name', 'savings', ['hidden-account']],
    ['another word', 'cof\u200bfees', []],
  ]);
});
