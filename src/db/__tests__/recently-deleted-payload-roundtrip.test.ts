// @vitest-environment node
import {
  type Account,
  type Book,
  type Category,
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type ItemPayload,
  type MinorUnits,
  parseFiledFigures,
  type SavedReport,
  type SavedTitle,
  type TaxFiling,
  type TaxRateRecord,
  utcMillis,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { payloadFromJson, payloadToJson } from '../repositories/recently-deleted-payload';
import { testBudget } from '../testing/budget-fixture';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { testGoal } from '../testing/goal-fixture';
import { testLoan } from '../testing/loan-fixture';

const account = {
  id: 'a1',
  name: 'Wallet',
  type: 'cash',
  last4: null,
  currency: 'USD',
  defaultBookId: 'home',
  colour: 3,
  sortOrder: 1,
  isDefault: false,
  isClosed: true,
} as Account;
const book = {
  id: 'b1',
  name: 'Shop',
  kind: 'business',
  colour: null,
  icon: null,
  sortOrder: 2,
  isDefault: false,
  isArchived: false,
} as Book;
const category = {
  id: 'c1',
  name: 'Food',
  kind: 'expense',
  parentId: null,
  colour: null,
  icon: null,
  emoji: '🍔',
  sortOrder: 0,
  isArchived: false,
} as Category;
const savedTitle = {
  id: 's1',
  pattern: 'cafe',
  matchMode: 'contains',
  categoryId: 'c1',
  subcategoryId: null,
  sortOrder: 0,
  createdAt: utcMillis(5),
} as SavedTitle;
const taxRate = {
  id: 't1',
  name: 'HST',
  label: 'HST',
  rate: 13000,
  isDefault: true,
  isArchived: false,
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(2),
} as TaxRateRecord;
const report: SavedReport = {
  id: 'r1' as SavedReport['id'],
  name: 'Trips',
  state: {
    version: CUSTOM_REPORT_STATE_VERSION,
    filter: EMPTY_REPORT_FILTER,
    view: DEFAULT_VIEW_SETTINGS,
  },
  sortOrder: 1,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(2),
};
const filing = {
  id: 'f1' as TaxFiling['id'],
  periodStart: '2026-01-01' as TaxFiling['periodStart'],
  periodEnd: '2026-03-31' as TaxFiling['periodEnd'],
  filedOn: '2026-04-15' as TaxFiling['filedOn'],
  taxLabel: null,
  bookId: null,
  note: 'first',
  filedFigures: parseFiledFigures([
    { currency: 'CAD', collected: 100, paid: 40, income: 900, expenses: 300 },
  ]),
  createdAt: utcMillis(1),
  updatedAt: utcMillis(2),
} as TaxFiling;

/** One payload of every type: a new type without a sample does not compile. */
const SAMPLES = {
  entry: { type: 'entry', entry: testEntry() },
  transfer: { type: 'transfer', halves: testTransfer('g1', account.id, account.id) },
  account: { type: 'account', account },
  category: {
    type: 'category',
    category,
    subcategories: [{ ...category, id: 'c2' as Category['id'], parentId: category.id }],
    savedTitles: [savedTitle],
    limits: [
      {
        budgetId: testBudget().id,
        categoryId: category.id,
        limitAmount: 5000 as MinorUnits,
        limitShare: null,
      },
    ],
  },
  book: { type: 'book', book },
  budget: {
    type: 'budget',
    budget: testBudget(),
    limits: [],
    manualEntryIds: ['entry-1'],
    excludedEntryIds: [],
  },
  goal: {
    type: 'goal',
    goal: testGoal(),
    // A waiting row is read back with a Due Date, so it is stored with one.
    entries: [testEntry({ status: 'scheduled', dueOn: testEntry().occurredOn })],
  },
  loan: { type: 'loan', loan: testLoan(), entries: [testEntry()] },
  'tax-rate': { type: 'tax-rate', taxRate },
  'saved-report': { type: 'saved-report', report },
  'tax-filing': { type: 'tax-filing', filing },
} satisfies Readonly<Record<ItemPayload['type'], ItemPayload>>;

describe('bin payload JSON, every type', () => {
  it.each(Object.values<ItemPayload>(SAMPLES))(
    'reads a $type payload back as written',
    (sample) => {
      expect(payloadFromJson(payloadToJson(sample))).toEqual(sample);
    },
  );

  it('writes the same text for every type, byte for byte', () => {
    const texts = Object.values<ItemPayload>(SAMPLES).map(payloadToJson).join('\n');
    expect(texts).toMatchInlineSnapshot(`
      "{"type":"entry","rows":[{"id":"entry-1","account_id":"default","category_id":"cat-groceries","subcategory_id":null,"kind":"standard","direction":"outflow","status":"posted","amount":1200,"currency":"CAD","occurred_on":"2026-12-12","time_of_day":null,"title":"","note":"","book_id":"home","tax_rate_id":null,"tax_label":null,"tax_rate":null,"tax_amount":null,"tax_is_manual":0,"equivalent_amount":null,"equivalent_currency":null,"transfer_group":null,"loan_id":null,"goal_id":null,"manual_budget_id":null,"excluded_budget_ids":"[]","schedule_kind":null,"due_on":null,"repeat_every":null,"repeat_unit":null,"repeat_end_on":null,"next_occurrence_created":0,"series_id":null,"series_on":null,"series_day":null,"created_at":1000,"updated_at":1000,"goal_takes_out":0,"loan_interest_amount":null,"tax_filing_id":null}]}
      {"type":"transfer","rows":[{"id":"g1-out","account_id":"a1","category_id":null,"subcategory_id":null,"kind":"transfer","direction":"outflow","status":"posted","amount":1200,"currency":"CAD","occurred_on":"2026-12-12","time_of_day":null,"title":"","note":"","book_id":"home","tax_rate_id":null,"tax_label":null,"tax_rate":null,"tax_amount":null,"tax_is_manual":0,"equivalent_amount":null,"equivalent_currency":null,"transfer_group":"g1","loan_id":null,"goal_id":null,"manual_budget_id":null,"excluded_budget_ids":"[]","schedule_kind":null,"due_on":null,"repeat_every":null,"repeat_unit":null,"repeat_end_on":null,"next_occurrence_created":0,"series_id":null,"series_on":null,"series_day":null,"created_at":1000,"updated_at":1000,"goal_takes_out":0,"loan_interest_amount":null,"tax_filing_id":null},{"id":"g1-in","account_id":"a1","category_id":null,"subcategory_id":null,"kind":"transfer","direction":"inflow","status":"posted","amount":1200,"currency":"CAD","occurred_on":"2026-12-12","time_of_day":null,"title":"","note":"","book_id":"home","tax_rate_id":null,"tax_label":null,"tax_rate":null,"tax_amount":null,"tax_is_manual":0,"equivalent_amount":null,"equivalent_currency":null,"transfer_group":"g1","loan_id":null,"goal_id":null,"manual_budget_id":null,"excluded_budget_ids":"[]","schedule_kind":null,"due_on":null,"repeat_every":null,"repeat_unit":null,"repeat_end_on":null,"next_occurrence_created":0,"series_id":null,"series_on":null,"series_day":null,"created_at":1000,"updated_at":1000,"goal_takes_out":0,"loan_interest_amount":null,"tax_filing_id":null}]}
      {"type":"account","account":{"id":"a1","name":"Wallet","type":"cash","last4":null,"currency":"USD","defaultBookId":"home","colour":3,"sortOrder":1,"isDefault":false,"isClosed":true}}
      {"type":"category","category":{"id":"c1","name":"Food","kind":"expense","parentId":null,"colour":null,"icon":null,"emoji":"🍔","sortOrder":0,"isArchived":false},"subcategories":[{"id":"c2","name":"Food","kind":"expense","parentId":"c1","colour":null,"icon":null,"emoji":"🍔","sortOrder":0,"isArchived":false}],"savedTitles":[{"id":"s1","pattern":"cafe","matchMode":"contains","categoryId":"c1","subcategoryId":null,"sortOrder":0,"createdAt":5}],"limits":[{"budget_id":"budget-1","category_id":"c1","limit_amount":5000,"limit_share":null}]}
      {"type":"book","book":{"id":"b1","name":"Shop","kind":"business","colour":null,"icon":null,"sortOrder":2,"isDefault":false,"isArchived":false}}
      {"type":"budget","budget":{"id":"budget-1","name":"Groceries","currency":"CAD","book_id":"home","kind":"automatic","side":"expense","amount":60000,"period_unit":"monthly","period_length":1,"start_date":"2026-01-01","end_date":null,"account_ids":"[]","included_category_ids":"[]","excluded_category_ids":"[]","count_balance_corrections":0,"count_loan_entries":0,"count_goal_deposits":0,"colour":null,"is_pinned":1,"limit_mode":"fixed","is_archived":0,"sort_order":0},"limits":[],"manualEntryIds":["entry-1"],"excludedEntryIds":[]}
      {"type":"goal","goal":{"id":"goal-1","name":"Holiday","currency":"CAD","target_amount":100000,"target_date":null,"colour":null,"icon":null,"emoji":null,"is_pinned":1,"is_archived":0,"sort_order":0},"rows":[{"id":"entry-1","account_id":"default","category_id":"cat-groceries","subcategory_id":null,"kind":"standard","direction":"outflow","status":"scheduled","amount":1200,"currency":"CAD","occurred_on":"2026-12-12","time_of_day":null,"title":"","note":"","book_id":"home","tax_rate_id":null,"tax_label":null,"tax_rate":null,"tax_amount":null,"tax_is_manual":0,"equivalent_amount":null,"equivalent_currency":null,"transfer_group":null,"loan_id":null,"goal_id":null,"manual_budget_id":null,"excluded_budget_ids":"[]","schedule_kind":null,"due_on":"2026-12-12","repeat_every":null,"repeat_unit":null,"repeat_end_on":null,"next_occurrence_created":0,"series_id":null,"series_on":null,"series_day":null,"created_at":1000,"updated_at":1000,"goal_takes_out":0,"loan_interest_amount":null,"tax_filing_id":null}]}
      {"type":"loan","loan":{"id":"loan-1","name":"Loan to Sam","direction":"lent","principal":100000,"currency":"CAD","book_id":"home","start_mode":"none","account_id":null,"plan_kind":"flexible","installment_count":null,"interval_count":null,"interval_unit":null,"first_due_date":null,"monthly_payment":null,"monthly_payment_is_manual":0,"counted_category_id":null,"source":null,"product":null,"note":null,"target_date":null,"colour":null,"icon":null,"emoji":null,"archived_installment_count":null,"is_pinned":1,"interest_category_id":null,"installment_payment_amount":null,"is_archived":0,"sort_order":0},"rows":[{"id":"entry-1","account_id":"default","category_id":"cat-groceries","subcategory_id":null,"kind":"standard","direction":"outflow","status":"posted","amount":1200,"currency":"CAD","occurred_on":"2026-12-12","time_of_day":null,"title":"","note":"","book_id":"home","tax_rate_id":null,"tax_label":null,"tax_rate":null,"tax_amount":null,"tax_is_manual":0,"equivalent_amount":null,"equivalent_currency":null,"transfer_group":null,"loan_id":null,"goal_id":null,"manual_budget_id":null,"excluded_budget_ids":"[]","schedule_kind":null,"due_on":null,"repeat_every":null,"repeat_unit":null,"repeat_end_on":null,"next_occurrence_created":0,"series_id":null,"series_on":null,"series_day":null,"created_at":1000,"updated_at":1000,"goal_takes_out":0,"loan_interest_amount":null,"tax_filing_id":null}]}
      {"type":"tax-rate","taxRate":{"id":"t1","name":"HST","label":"HST","rate":13000,"isDefault":true,"isArchived":false,"sortOrder":0,"createdAt":1,"updatedAt":2}}
      {"type":"saved-report","report":{"id":"r1","name":"Trips","state":{"version":1,"filter":{"period":{"kind":"rolling","preset":"this-month"},"books":[],"accountIds":[],"side":"all","categoryIds":[],"notTheseCategories":false,"subcategoryIds":[],"noSubcategory":false,"tax":{"kind":"any"},"currencies":[],"search":"","minAmount":"","maxAmount":""},"view":{"view":"list","groupBy":"main-category","thenBy":"none","compareKind":"periods","periodA":null,"periodB":null,"bookA":null,"bookB":null,"trendMode":"income-expense","showBy":"auto"}},"sortOrder":1,"createdAt":1,"updatedAt":2}}
      {"type":"tax-filing","filing":{"id":"f1","periodStart":"2026-01-01","periodEnd":"2026-03-31","filedOn":"2026-04-15","taxLabel":null,"bookId":null,"note":"first","filedFigures":[{"currency":"CAD","collected":100,"paid":40,"income":900,"expenses":300}],"createdAt":1,"updatedAt":2}}"
    `);
  });

  it('refuses text that names no known type', () => {
    for (const type of ['other', 'toString', '__proto__', 'constructor', 7, null, undefined]) {
      expect(payloadFromJson(JSON.stringify({ type, rows: [] }))).toBeNull();
    }
    expect(payloadFromJson('{"__proto__":{"type":"entry"}}')).toBeNull();
    for (const text of ['not json', 'null', '[]', '"entry"', '{}']) {
      expect(payloadFromJson(text)).toBeNull();
    }
  });
});
