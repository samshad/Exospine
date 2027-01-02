import { describe, expect, it } from 'vitest';
import { firstChoices, type Category, type CategoryId } from '@/domain';
import { FULL_LIST, id, OLD_TWELVE, withChanged } from '../ready-made/__tests__/people';

const mains = (people: readonly Category[], kind: Category['kind'] = 'expense'): Category[] =>
  people.filter((row) => row.parentId === null && row.kind === kind);

const EXPENSES = mains(FULL_LIST);

const row = (key: string, from: readonly Category[] = EXPENSES): Category => {
  const found = from.find((category) => category.id === id(key));
  if (found === undefined) throw new Error(`fixture: ${key}`);
  return found;
};

const used = (counts: Readonly<Record<string, number>>): ReadonlyMap<CategoryId, number> =>
  new Map(Object.entries(counts).map(([key, count]) => [id(key), count]));

const shown = (
  pickable: readonly Category[],
  counts: Readonly<Record<string, number>> = {},
  chosen: string | null = null,
  lead: Category | null = null,
): string[] =>
  firstChoices(pickable, chosen === null ? null : id(chosen), { recent: used(counts), lead }).map(
    (category) => category.name,
  );

const FIRST_EIGHT = [
  'Groceries',
  'Dining Out',
  'Bills and Utilities',
  'Housing',
  'Health',
  'Car',
  'Shopping',
  'Other Expense',
];
const FIRST_SEVEN = FIRST_EIGHT.slice(0, 7);

/** One Entry each in the first seven of the list. */
const SEVEN_USED = {
  'cat-groceries': 3,
  'cat-dining-out': 3,
  'cat-utilities': 3,
  'cat-housing': 3,
  'cat-health': 3,
  'cat-car': 3,
  'cat-shopping': 3,
};

describe('the first choices of a person with the full list', () => {
  it('shows a new person the eight names the Owner settled (R13)', () => {
    expect(shown(EXPENSES)).toEqual(FIRST_EIGHT);
  });

  it('puts the most used ones in and fills up from the top of the list (R13)', () => {
    expect(shown(EXPENSES, { 'cat-pets': 9, 'cat-travel': 5 })).toEqual([
      ...FIRST_EIGHT.slice(0, 6),
      'Travel',
      'Pets',
    ]);
  });

  it('keeps the order of the list, however often each one is used (R13)', () => {
    expect(shown(EXPENSES, { 'cat-pets': 50, 'cat-travel': 20, 'cat-groceries': 1 })).toEqual([
      ...FIRST_EIGHT.slice(0, 6),
      'Travel',
      'Pets',
    ]);
  });

  it('drops a less used one for a more used one from far down the list (R13)', () => {
    const counts = { ...SEVEN_USED, 'cat-other-expense': 1, 'cat-pets': 2 };
    expect(shown(EXPENSES, counts)).toEqual([...FIRST_SEVEN, 'Pets']);
  });

  it('gives the last place to the earlier of two equally used ones (R13)', () => {
    const counts = { 'cat-children': 1, 'cat-travel': 1, ...SEVEN_USED };
    expect(shown(EXPENSES, counts)).toEqual([...FIRST_SEVEN, 'Travel']);
    expect(shown(EXPENSES, { ...counts, 'cat-children': 2 })).toEqual([...FIRST_SEVEN, 'Children']);
  });
});

describe('the chosen Category among the first choices', () => {
  it('stands last when it is not among the eight (R14)', () => {
    expect(shown(EXPENSES, {}, 'cat-travel')).toEqual([...FIRST_EIGHT, 'Travel']);
  });

  it('stands last even when the list has it before one of the eight (R14)', () => {
    expect(shown(EXPENSES, { 'cat-pets': 3 }, 'cat-other-expense')).toEqual([
      ...FIRST_SEVEN,
      'Pets',
      'Other Expense',
    ]);
  });

  it('is not shown twice when it is one of the eight (R14)', () => {
    expect(shown(EXPENSES, {}, 'cat-health')).toEqual(FIRST_EIGHT);
  });

  it('leaves an archived one out, however often it was used (R13)', () => {
    const counts = { 'cat-pets': 99 };
    const archived = withChanged(EXPENSES, { 'cat-pets': { isArchived: true } });
    expect(shown(EXPENSES, counts)).toContain('Pets');
    expect(shown(archived, counts)).toEqual(FIRST_EIGHT);
  });

  it('shows an archived one while it is the chosen one (R14)', () => {
    const archived = withChanged(EXPENSES, { 'cat-pets': { isArchived: true } });
    expect(shown(archived, {}, 'cat-pets')).toEqual([...FIRST_EIGHT, 'Pets']);
  });
});

describe('the first choices with a Category that leads (R23)', () => {
  const lead = row('cat-business-costs');
  const counts = { 'cat-pets': 9 };

  it('shows the lead alone when nothing is chosen (R23)', () => {
    expect(shown(EXPENSES, counts, null, lead)).toEqual(['Business Costs']);
  });

  it('shows the lead and then the chosen one (R23)', () => {
    expect(shown(EXPENSES, counts, 'cat-travel', lead)).toEqual(['Business Costs', 'Travel']);
    expect(shown(EXPENSES, counts, 'cat-groceries', lead)).toEqual(['Business Costs', 'Groceries']);
  });

  it('shows the lead once when it is the chosen one (R23)', () => {
    expect(shown(EXPENSES, counts, 'cat-business-costs', lead)).toEqual(['Business Costs']);
  });
});

describe('a person with fewer than eight', () => {
  const incomes = mains(OLD_TWELVE, 'income');

  it('shows all of them in the order of the list (R13)', () => {
    const all = ['Salary', 'Business Income', 'Other Income'];
    expect(shown(incomes)).toEqual(all);
    expect(shown(incomes, { 'cat-other-income': 7 })).toEqual(all);
    expect(shown(incomes, {}, 'cat-other-income')).toEqual(all);
  });
});
