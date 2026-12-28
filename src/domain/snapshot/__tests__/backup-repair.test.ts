import { describe, it } from 'vitest';
import type { BackupData } from '../backup-schema';
import {
  backup,
  binned,
  budget,
  category,
  entry,
  expectRepair,
  limit,
  marker,
  savedTitle,
} from './backup-repair-data';

const base = backup().categories;
const withCategories = (...more: BackupData['categories']) => [...base, ...more];
const unchanged = (data: BackupData) => {
  expectRepair(data, {}, 0);
};

/** One Entry that needs a repair: it ends with `fixed` changed and nothing else. */
function expectEntry(
  broken: Parameters<typeof entry>[1],
  fixed: Parameters<typeof entry>[1],
  count: number,
  over: Partial<BackupData> = {},
): void {
  const input = backup({ ...over, entries: [entry('e1', broken)] });
  expectRepair(input, { entries: [entry('e1', { ...broken, ...fixed })] }, count);
}

describe('a Category whose main Category is missing (R1)', () => {
  it('becomes a main Category, in its place among the others', () => {
    const orphan = category('latte', 'gone', { sort_order: 3 });
    const input = backup({ categories: [orphan, ...base] });
    const promoted = category('latte', null, { sort_order: 3 });
    expectRepair(input, { categories: [promoted, ...base] }, 1);
  });
});

describe('an Entry whose Category is missing (R2, R3)', () => {
  it('takes the live main Category named as its Subcategory', () => {
    expectEntry(
      { category_id: 'gone', subcategory_id: 'fun' },
      { category_id: 'fun', subcategory_id: null },
      1,
    );
  });

  it('takes the main Category of its live Subcategory', () => {
    expectEntry(
      { category_id: 'gone', subcategory_id: 'coffee' },
      { category_id: 'food', subcategory_id: 'coffee' },
      1,
    );
  });

  it('takes the Subcategory that becomes a main Category, and counts both repairs', () => {
    const input = backup({
      categories: withCategories(category('latte', 'gone')),
      entries: [entry('e1', { category_id: 'gone', subcategory_id: 'latte' })],
    });
    expectRepair(
      input,
      {
        categories: withCategories(category('latte')),
        entries: [entry('e1', { category_id: 'latte', subcategory_id: null })],
      },
      2,
    );
  });

  it('loses the link when it has no Subcategory, keeping amount and Account', () => {
    expectEntry({ category_id: 'gone' }, { category_id: null }, 1);
  });

  it('loses both links and counts two when the Subcategory is missing too', () => {
    expectEntry(
      { category_id: 'gone', subcategory_id: 'gone-sub' },
      { category_id: null, subcategory_id: null },
      2,
    );
  });
});

describe('an Entry whose Subcategory moved or is missing (R2b, R4)', () => {
  it.each([
    ['another live Category', 'fun'],
    ['no Category', null],
  ])('takes a promoted Subcategory as its Category when it had %s', (_, category_id) => {
    const input = backup({
      categories: withCategories(category('latte', 'gone')),
      entries: [entry('e1', { category_id, subcategory_id: 'latte' })],
    });
    expectRepair(
      input,
      {
        categories: withCategories(category('latte')),
        entries: [entry('e1', { category_id: 'latte', subcategory_id: null })],
      },
      2,
    );
  });

  it.each(['food', null])('loses a missing Subcategory and keeps Category %s', (category_id) => {
    expectEntry({ category_id, subcategory_id: 'gone' }, { subcategory_id: null }, 1);
  });
});

describe('an Entry whose Goal is missing (R5)', () => {
  const broken = { goal_id: 'trip', goal_takes_out: 1 };

  it('loses the Goal, keeps goal_takes_out and counts one', () => {
    expectEntry(broken, { goal_id: null }, 1);
  });

  it('loses the Goal and counts nothing when the Goal has a Delete Marker', () => {
    expectEntry(broken, { goal_id: null }, 0, { delete_markers: [marker('goals', 'trip')] });
  });

  it('does not take the Delete Marker of another table as the Goal marker', () => {
    expectEntry(broken, { goal_id: null }, 1, { delete_markers: [marker('loans', 'trip')] });
  });

  it('counts each half of a Transfer that names the same missing Goal', () => {
    const half = (id: string, goal_id: string | null) =>
      entry(id, { kind: 'transfer', category_id: null, transfer_group: 't1', goal_id });
    const input = backup({ entries: [half('out', 'trip'), half('in', 'trip')] });
    expectRepair(input, { entries: [half('out', null), half('in', null)] }, 2);
  });

  it('counts a missing Category and a missing Goal on one Entry as two', () => {
    expectEntry({ category_id: 'gone', goal_id: 'trip' }, { category_id: null, goal_id: null }, 2);
  });
});

const loanKinds = ['loan-principal', 'loan-payment', 'loan-forgiveness'] as const;
const interests = [null, 4667] as const;

describe('an Entry whose Loan is missing (R6)', () => {
  const cleared = { loan_id: null, loan_interest_amount: null };
  const ordinary = { ...cleared, kind: 'standard' };

  it.each(loanKinds.flatMap((kind) => interests.map((interest) => [kind, interest] as const)))(
    'makes a %s row with interest %s an ordinary Entry when it has Account and Category',
    (kind, loan_interest_amount) => {
      expectEntry({ kind, loan_interest_amount, loan_id: 'car', amount: 88000 }, ordinary, 1);
    },
  );

  it('keeps the kind of a standard Entry that names a missing Loan', () => {
    expectEntry({ loan_id: 'car' }, cleared, 1);
  });

  it.each([
    ['a skipped payment', { kind: 'loan-payment', status: 'skipped' }],
    ['a scheduled Principal row, which is no Installment', { status: 'scheduled' }],
  ])('repairs %s', (_, over) => {
    expectEntry({ kind: 'loan-principal', ...over, loan_id: 'car' }, ordinary, 1);
  });

  it('repairs a row whose Category was taken from its Subcategory', () => {
    expectEntry(
      { kind: 'loan-payment', loan_id: 'car', category_id: 'gone', subcategory_id: 'coffee' },
      { ...ordinary, category_id: 'food' },
      2,
    );
  });

  it.each([
    ['no Account', { account_id: null }],
    ['no Category', { category_id: null }],
  ])('leaves every field of a row with %s', (_, over) => {
    const row = { kind: 'loan-principal', loan_id: 'car', loan_interest_amount: 4667, ...over };
    unchanged(backup({ entries: [entry('e1', row)] }));
  });

  it('keeps the Loan link of a row whose missing Category was just cleared', () => {
    expectEntry(
      { kind: 'loan-payment', loan_id: 'car', category_id: 'gone' },
      { category_id: null },
      1,
    );
  });

  const waiting = { kind: 'loan-payment', status: 'scheduled', loan_id: 'car' };

  it('leaves a waiting Installment as it is', () => {
    unchanged(backup({ entries: [entry('e1', { ...waiting, loan_interest_amount: 4667 })] }));
  });

  it('keeps the Loan link of a waiting Installment while repairing its other links', () => {
    expectEntry({ ...waiting, goal_id: 'trip' }, { goal_id: null }, 1);
  });
});

describe('a Category Limit (R7)', () => {
  const budgets = [budget('b1')];
  const kept = [limit('b1', 'food'), limit('b1', 'fun')];

  it('is dropped, with no Delete Marker, when its Budget is not in the file', () => {
    const limits = [limit('b1', 'food'), limit('gone', 'food'), limit('b1', 'fun')];
    const input = backup({ budgets, budget_category_limits: limits });
    expectRepair(input, { budget_category_limits: kept }, 1);
  });

  it('is dropped when its Budget is only in Recently Deleted', () => {
    const input = backup({
      budgets,
      budget_category_limits: [...kept, limit('old', 'food')],
      recently_deleted: [binned('budget', 'old')],
    });
    expectRepair(input, { budget_category_limits: kept }, 1);
  });
});

describe('a Saved Title (R8, R8b, R9, R10)', () => {
  const other = savedTitle('rent', 'fun');

  /** The title `shop` is between two states; its healthy neighbour stays first. */
  function expectTitle(
    broken: BackupData['saved_titles'][number],
    fixed: BackupData['saved_titles'],
    over: Partial<BackupData> = {},
  ): void {
    const input = backup({ ...over, saved_titles: [other, broken] });
    expectRepair(input, { saved_titles: [other, ...fixed] }, 1);
  }

  it('takes the live main Category named as its Subcategory', () => {
    expectTitle(savedTitle('shop', 'gone', 'food'), [savedTitle('shop', 'food')]);
  });

  it('takes the main Category of its live Subcategory', () => {
    expectTitle(savedTitle('shop', 'gone', 'coffee'), [savedTitle('shop', 'food', 'coffee')]);
  });

  it('is dropped when the main Category of its Subcategory is only in Recently Deleted', () => {
    expectTitle(savedTitle('shop', 'gone', 'mocha'), [], {
      categories: withCategories(category('mocha', 'old')),
      recently_deleted: [binned('category', 'old')],
    });
  });

  it.each([null, 'gone-sub'])(
    'is dropped when its Category is missing and its Subcategory is %s',
    (subcategory_id) => {
      expectTitle(savedTitle('shop', 'gone', subcategory_id), []);
    },
  );

  it('is dropped when its Category is only in Recently Deleted', () => {
    expectTitle(savedTitle('shop', 'old'), [], {
      recently_deleted: [binned('category', 'old')],
    });
  });

  it('loses a missing Subcategory', () => {
    expectTitle(savedTitle('shop', 'food', 'gone'), [savedTitle('shop', 'food')]);
  });

  it('loses a Subcategory that is only in Recently Deleted', () => {
    expectTitle(savedTitle('shop', 'food', 'oldsub'), [savedTitle('shop', 'food')], {
      recently_deleted: [binned('category', 'oldsub')],
    });
  });

  it('takes a promoted Subcategory as its Category', () => {
    const input = backup({
      categories: withCategories(category('latte', 'gone')),
      saved_titles: [savedTitle('shop', 'food', 'latte')],
    });
    expectRepair(
      input,
      {
        categories: withCategories(category('latte')),
        saved_titles: [savedTitle('shop', 'latte')],
      },
      2,
    );
  });

  it('follows a promoted Subcategory together with an Entry, counting three', () => {
    const input = backup({
      categories: withCategories(category('latte', 'gone')),
      entries: [entry('e1', { category_id: 'gone', subcategory_id: 'latte' })],
      saved_titles: [savedTitle('shop', 'gone', 'latte')],
    });
    expectRepair(
      input,
      {
        categories: withCategories(category('latte')),
        entries: [entry('e1', { category_id: 'latte', subcategory_id: null })],
        saved_titles: [savedTitle('shop', 'latte')],
      },
      3,
    );
  });
});

describe('a link to something in Recently Deleted', () => {
  const payment = { kind: 'loan-payment', loan_id: 'car', goal_id: 'trip' };

  it('keeps a binned Goal, Loan and Category, and a Subcategory listed by its main item', () => {
    unchanged(
      backup({
        entries: [entry('e1', { ...payment, category_id: 'old', subcategory_id: 'oldsub' })],
        recently_deleted: [
          binned('goal', 'trip'),
          binned('loan', 'car'),
          binned('category', 'old', '["old","oldsub"]'),
        ],
      }),
    );
  });

  it('keeps a live Subcategory under a binned main Category', () => {
    unchanged(
      backup({
        categories: withCategories(category('mocha', 'old')),
        entries: [entry('e1', { category_id: 'old', subcategory_id: 'mocha' })],
        recently_deleted: [binned('category', 'old')],
      }),
    );
  });

  it('counts a Category that only a deleted Entry lists as missing', () => {
    expectEntry({ category_id: 'old' }, { category_id: null }, 1, {
      recently_deleted: [binned('entry', 'e0', '["old"]')],
    });
  });

  it('holds nothing through unreadable category_ids text', () => {
    expectEntry({ category_id: 'old', subcategory_id: 'oldsub' }, { subcategory_id: null }, 1, {
      recently_deleted: [binned('category', 'old', '["oldsub"')],
    });
  });

  it('takes a Goal as binned only from a goal item', () => {
    expectEntry({ goal_id: 'trip' }, { goal_id: null }, 1, {
      recently_deleted: [binned('loan', 'trip')],
    });
  });
});

describe('a file or a link that stays as it is', () => {
  it('gives back a healthy file unchanged', () => {
    unchanged(
      backup({
        entries: [
          entry('e1', { subcategory_id: 'coffee' }),
          entry('e2', { category_id: null }),
          entry('e3', { category_id: 'fun' }),
        ],
        saved_titles: [savedTitle('shop', 'food', 'coffee'), savedTitle('rent', 'fun')],
        budgets: [budget('b1')],
        budget_category_limits: [limit('b1', 'food')],
      }),
    );
  });

  it('keeps a Limit whose Category is gone', () => {
    unchanged(backup({ budgets: [budget('b1')], budget_category_limits: [limit('b1', 'gone')] }));
  });

  it('keeps a lone Transfer half', () => {
    const half = entry('e1', { kind: 'transfer', category_id: null, transfer_group: 't1' });
    unchanged(backup({ entries: [half] }));
  });

  it('keeps the other optional links of an Entry and a Budget', () => {
    const links = {
      tax_rate_id: 'gone-rate',
      manual_budget_id: 'gone-budget',
      excluded_budget_ids: '["gone-budget"]',
      tax_filing_id: 'gone-filing',
    };
    const narrowed = { ...budget('b1'), included_category_ids: '["gone"]' };
    unchanged(backup({ entries: [entry('e1', links)], budgets: [narrowed] }));
  });

  it('keeps the Category links of a Loan', () => {
    const loan = {
      id: 'car',
      name: 'Car',
      direction: 'borrowed',
      principal: 100000,
      currency: 'CAD',
      book_id: 'home',
      start_mode: 'none',
      account_id: null,
      plan_kind: 'flexible',
      installment_count: null,
      interval_count: null,
      interval_unit: null,
      first_due_date: null,
      monthly_payment: null,
      monthly_payment_is_manual: 0,
      counted_category_id: 'gone',
      source: null,
      product: null,
      note: null,
      colour: null,
      icon: null,
      emoji: null,
      archived_installment_count: null,
      is_pinned: 1,
      is_archived: 0,
      sort_order: 0,
      created_at: 1,
      updated_at: 1,
      target_date: null,
      interest_category_id: 'gone',
      installment_payment_amount: null,
    };
    unchanged(backup({ loans: [loan] }));
  });

  it('keeps a Transfer of three halves', () => {
    const half = (id: string) =>
      entry(id, { kind: 'transfer', category_id: null, transfer_group: 't1' });
    unchanged(backup({ entries: [half('a'), half('b'), half('c')] }));
  });

  it('keeps ids of deleted things inside a Saved Report and inside Recently Deleted', () => {
    const report = {
      id: 'r1',
      name: 'Old',
      filter: '{"categoryIds":["gone"],"accountIds":["gone-account"]}',
      sort_order: 0,
      created_at: 1,
      updated_at: 1,
    };
    const item = {
      ...binned('entry', 'e0', '["gone"]'),
      rows_json: '[{"category_id":"gone","goal_id":"gone","loan_id":"gone"}]',
    };
    unchanged(backup({ saved_reports: [report], recently_deleted: [item] }));
  });
});
