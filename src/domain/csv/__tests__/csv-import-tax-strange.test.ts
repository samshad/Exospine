/** Tax payment rows of a file changed by hand (#706): each is saved or named, and none stops the import. */
import { describe, expect, it } from 'vitest';

import { utcMillis } from '../../dates/instant';
import { buildImportPlan } from '../csv-import-plan';
import { parseCsvText } from '../csv-rfc4180';
import {
  archivedBook,
  closedCard,
  defaultCash,
  homeBook,
  mustOk,
  usd,
} from './csv-import-plan-fixtures';

/** A good row; each case changes some of its cells. */
const GOOD = {
  id: 'a',
  account: 'Cash',
  account_last4: '',
  amount: '-5.00',
  currency: 'USD',
  date: '2026-01-02',
  time: '',
  kind: 'tax_settlement',
  direction: 'outflow',
  status: 'posted',
  book: '',
  title: '',
  pair_id: '',
  loan_id: '',
  next_created: '',
  equivalent_amount: '',
  equivalent_currency: '',
  tax_rate: '',
  tax_amount: '',
};

function planOf(cells: Partial<typeof GOOD>) {
  let seq = 0;
  const table = [Object.keys(GOOD), Object.values({ ...GOOD, ...cells })];
  return buildImportPlan({
    table: mustOk(parseCsvText(table.map((line) => line.join(',')).join('\n'))),
    format: 'v1',
    existingBooks: [homeBook, archivedBook],
    existingAccounts: [defaultCash, closedCard],
    existingCategories: [],
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: usd,
    now: utcMillis(9000),
    generateId: () => `gen-${String(++seq)}`,
  });
}

describe('a strange CSV row of a tax payment (#706)', () => {
  it.each<[string, Partial<typeof GOOD>]>([
    ['a closed Account', { account: 'Old Visa', account_last4: '9999' }],
    ['an archived Book', { book: 'Old Biz' }],
    ['a new Book and Account', { book: 'New Biz', account: 'New bank' }],
    ['an Account in another currency', { currency: 'JPY', amount: '-500' }],
    ['no currency', { currency: '' }],
    ['the largest amount', { amount: '-90000000000.00' }],
    ['a pair', { pair_id: 'p1' }],
    ['a loan', { loan_id: 'l1' }],
    ['a next occurrence', { next_created: 'true' }],
    ['an Equivalent in its own currency', { equivalent_amount: '4', equivalent_currency: 'USD' }],
    ['an Equivalent of 0', { equivalent_amount: '0', equivalent_currency: 'CAD' }],
    ['the longest title', { title: 'x'.repeat(500) }],
    ['a date long ago', { date: '1900-01-01' }],
  ])('with %s is saved', (_, cells) => {
    const plan = planOf(cells);
    expect(plan.skippedRows).toEqual([]);
    expect(plan.entriesToSave).toMatchObject([{ kind: 'tax-settlement', transferGroup: null }]);
  });

  it.each<[string, Partial<typeof GOOD>]>([
    ['an amount too large', { amount: '-9999999999999999.00' }],
    ['an unknown currency', { currency: 'QQQ' }],
    ['a date that does not exist', { date: '2026-02-30' }],
    ['a time that does not exist', { time: '25:00' }],
    ['a title too long', { title: 'x'.repeat(501) }],
    ['half an Equivalent', { equivalent_amount: '4' }],
    ['more tax than its amount', { tax_rate: '10', tax_amount: '6.00' }],
  ])('with %s is refused in a sentence', (_, cells) => {
    const plan = planOf(cells);
    expect(plan.entriesToSave).toEqual([]);
    expect(plan.skippedRows).toEqual([expect.stringMatching(/^Row 2: \S/)]);
  });
});
