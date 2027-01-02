// @vitest-environment node
import { type Category, type CurrencyCode, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listCategories } from '../repositories/categories-repository';
import { confirmMainCurrencyStatements } from '../repositories/first-run-repository';
import { migrate } from '../schema/migrate';
import { createMemoryClient } from '../testing/memory-client';

const BDT = 'BDT' as CurrencyCode;
let client: DbClient;

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
};

const newPerson = async () => {
  await open();
  await client.transaction(confirmMainCurrencyStatements(BDT, utcMillis(1000)));
  return listCategories(client);
};

afterEach(async () => {
  await client.close();
});

const EXPENSE = [
  ['Groceries', 'ShoppingCart'],
  ['Dining Out', 'Utensils'],
  ['Bills and Utilities', 'Zap'],
  ['Housing', 'House'],
  ['Health', 'HeartPulse'],
  ['Car', 'Car'],
  ['Shopping', 'ShoppingBag'],
  ['Other Expense', 'Tag'],
  ['House and Garden', 'Hammer'],
  ['Personal Care', 'Scissors'],
  ['Clothing', 'Shirt'],
  ['Transport', 'Bus'],
  ['Travel', 'Plane'],
  ['Entertainment', 'Film'],
  ['Hobbies and Sports', 'Dumbbell'],
  ['Children', 'Baby'],
  ['Pets', 'PawPrint'],
  ['Education', 'GraduationCap'],
  ['Gifts and Giving', 'Gift'],
  ['Insurance', 'Umbrella'],
  ['Bank, Tax and Legal', 'Landmark'],
  ['Business Costs', 'Briefcase'],
];

const INCOME = [
  ['Salary', 'Wallet'],
  ['Pension and Retirement', 'Armchair'],
  ['Government Benefits', 'HandCoins'],
  ['Business Income', 'Store'],
  ['Savings and Investments', 'PiggyBank'],
  ['Rental Income', 'KeyRound'],
  ['Family and Gifts', 'Users'],
  ['Other Income', 'CirclePlus'],
];

const WRITTEN_GROUPS: Record<string, string[]> = {
  Pets: [
    'Pet food',
    'Vet',
    'Pet medicine',
    'Pet insurance',
    'Grooming',
    'Boarding and sitting',
    'Pet supplies',
  ],
  'Bills and Utilities': [
    'Electricity',
    'Heating and gas',
    'Water and sewer',
    'Garbage and recycling',
    'Mobile phone',
    'Home phone',
    'Internet',
    'TV and cable',
  ],
  Salary: [
    'Regular pay',
    'Overtime',
    'Bonus',
    'Commission',
    'Tips',
    'Second job',
    'Vacation pay',
    'Severance',
    'Sick or disability pay',
  ],
};

const OTHER_COUNTS: Record<string, number> = {
  Groceries: 7,
  'Dining Out': 7,
  Housing: 8,
  Health: 15,
  Car: 13,
  Shopping: 6,
  'Other Expense': 5,
  'House and Garden': 11,
  'Personal Care': 5,
  Clothing: 6,
  Transport: 5,
  Travel: 9,
  Entertainment: 11,
  'Hobbies and Sports': 7,
  Children: 9,
  Education: 6,
  'Gifts and Giving': 9,
  Insurance: 4,
  'Bank, Tax and Legal': 12,
  'Business Costs': 20,
  'Pension and Retirement': 7,
  'Government Benefits': 8,
  'Business Income': 7,
  'Savings and Investments': 4,
  'Rental Income': 4,
  'Family and Gifts': 5,
  'Other Income': 8,
};

const mains = (all: Category[]) => all.filter((c) => c.parentId === null);
const under = (all: Category[], parent?: Category) => all.filter((c) => c.parentId === parent?.id);
const places = (group: Category[]) => group.map((c) => c.sortOrder);
const fromZero = (length: number) => Array.from({ length }, (_, index) => index);

describe('R24: what a new person has after choosing the Main Currency', () => {
  it('sees the 30 Categories, Expense and Income apart, in order, each with its picture', async () => {
    const main = mains(await newPerson());
    const shown = (kind: string) =>
      main.filter((c) => c.kind === kind).map((c) => [c.name, c.icon]);
    expect(shown('expense')).toEqual(EXPENSE);
    expect(shown('income')).toEqual(INCOME);
    expect(main).toHaveLength(30);
  });

  it('sees every Subcategory under its own Category, in order, 242 in all', async () => {
    const all = await newPerson();
    const main = mains(all);
    for (const [name, subs] of Object.entries(WRITTEN_GROUPS)) {
      const parent = main.find((c) => c.name === name);
      expect(under(all, parent).map((c) => c.name)).toEqual(subs);
    }
    const counts = main
      .filter((c) => !(c.name in WRITTEN_GROUPS))
      .map((c) => [c.name, under(all, c).length] as const);
    expect(Object.fromEntries(counts)).toEqual(OTHER_COUNTS);
    expect(all.filter((c) => c.parentId !== null)).toHaveLength(242);
    for (const parent of main) {
      for (const sub of under(all, parent)) expect(sub.kind).toBe(parent.kind);
    }
  });

  it('sees no picture on a Subcategory, no colour, no emoji and nothing archived (plan B4)', async () => {
    const all = await newPerson();
    expect(all).toHaveLength(272);
    expect(all.filter((c) => c.parentId !== null && c.icon !== null)).toEqual([]);
    expect(all.filter((c) => c.colour !== null)).toEqual([]);
    expect(all.filter((c) => c.emoji !== null)).toEqual([]);
    expect(all.filter((c) => c.isArchived)).toEqual([]);
  });

  it('sees places counted from 0 in Expense, in Income and under each Category (plan B4)', async () => {
    const all = await newPerson();
    const main = mains(all);
    expect(places(main.filter((c) => c.kind === 'expense'))).toEqual(fromZero(22));
    expect(places(main.filter((c) => c.kind === 'income'))).toEqual(fromZero(8));
    for (const parent of main) {
      const group = under(all, parent);
      expect(places(group)).toEqual(fromZero(group.length));
    }
  });

  it('has one same time as created and changed on every Category (plan B4)', async () => {
    await newPerson();
    expect(await client.query('SELECT DISTINCT created_at, updated_at FROM categories')).toEqual([
      { created_at: 1000, updated_at: 1000 },
    ]);
  });
});
