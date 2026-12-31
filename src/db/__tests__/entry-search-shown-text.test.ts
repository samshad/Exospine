// @vitest-environment node
/**
 * Entries search, 02 §4.4 rule 15: text as the app or another page shows it finds its Entry.
 * Amounts follow the number format (03 §2.7.2: "1 234,56", Symbol position "After"), case does not
 * count for a Greek sigma, and characters nobody sees do not count at all.
 */
import {
  buildCurrencyRegistry,
  type CurrencyCode,
  type CurrencyInfo,
  DEFAULT_MARKS,
  EMPTY_FILTER,
  type EntryId,
  type MinorUnits,
  type NumberMarks,
} from '@/domain';
import { afterAll, beforeAll, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listFilteredPage } from '../repositories/filtered-entries';
import { migrate } from '../schema/migrate';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { entrySeed } from '../testing/seeds';

const made = buildCurrencyRegistry();
const info = (code: CurrencyCode): CurrencyInfo => {
  if (!made.ok) throw new Error('registry');
  const found = made.value.find(code);
  if (!found.ok) throw new Error('currency');
  return found.value;
};
const e = (id: string, title: string, amount = 777) =>
  testEntry({ id: id as EntryId, title, amount: amount as MinorUnits });

let client: DbClient;
beforeAll(async () => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction(
    entrySeed([
      e('thousand', 'rent', 125050),
      e('thousand-near', 'rent', 125051),
      e('million', 'house', 1025050000),
      e('words', 'box 1', 25050),
      e('part', 'other', 25050),
      e('twelve', 'lunch', 1250),
      e('twelve-near', 'lunch', 1251),
      e('street-small', 'Οδοστρωμα'),
      e('street-capital', 'ΟΔΟΣ'),
      e('coffee', 'coffee beans'),
      e('hidden', 'gar\u200bden\u00ad chair'),
    ]),
  );
});
afterAll(async () => {
  await client.close();
});

async function find(search: string, marks: NumberMarks): Promise<string[]> {
  const page = await listFilteredPage(
    client,
    { ...EMPTY_FILTER, search },
    {
      scope: { kind: 'all' },
      budgets: [],
      info,
      currencies: ['CAD' as CurrencyCode],
      marks,
    },
    null,
  );
  return page.entries.map((x) => x.id as string).sort();
}

const SPACE: NumberMarks = { decimal: ',', thousands: ' ' };

it.each([
  // "words" stays: "1" is in its title and 250,50 is its amount.
  ['a space', '1 250,50', ['thousand', 'words']],
  ['a no-break space', '1\u00a0250,50', ['thousand', 'words']],
  ['a narrow no-break space', '1\u202f250,50', ['thousand', 'words']],
  ['two groups', '10 250 500,00', ['million']],
  ['no decimals yet', 'rent 1 250', ['thousand', 'thousand-near']],
  ['a word before it', 'rent 1 250,50', ['thousand']],
  ['the sign after it', 'rent 1 250,50 $', ['thousand']],
  ['no mark at all (works today)', '1250,50', ['thousand']],
  ['a last group that is too short', 'rent 1 25,50', []],
])('finds an amount in the format "1 234,56" with %s', async (_name, typed, ids) => {
  expect(await find(typed, SPACE)).toEqual(ids);
});

it.each([
  ['$12.50', DEFAULT_MARKS],
  ['12.50$', DEFAULT_MARKS],
  ['12.50 $', DEFAULT_MARKS],
  ['12.50\u00a0$', DEFAULT_MARKS],
  ['\u221212.50\u00a0$', DEFAULT_MARKS],
  ['12,50 $', SPACE],
])('finds an amount with the sign after it: %j', async (typed, marks) => {
  expect(await find(typed, marks)).toEqual(['twelve']);
});

it.each([
  ['capitals typed', 'ΟΔΟΣ'],
  ['small letters typed', 'οδοσ'],
  ['a small word with its last letter form', 'οδος'],
])('finds a Greek word in either case: %s', async (_name, typed) => {
  expect(await find(typed, DEFAULT_MARKS)).toEqual(['street-capital', 'street-small']);
});

it.each([
  ['none (works today)', 'coffee', ['coffee']],
  ['a zero-width space', 'cof\u200bfee', ['coffee']],
  ['a left-to-right mark', '\u200ecoffee', ['coffee']],
  ['a right-to-left mark', 'coffee\u200f beans', ['coffee']],
  ['a soft hyphen', 'cof\u00adfee', ['coffee']],
  ['none, when the stored title holds them', 'garden chair', ['hidden']],
])('ignores characters nobody sees: %s', async (_name, typed, ids) => {
  expect(await find(typed, DEFAULT_MARKS)).toEqual(ids);
});
