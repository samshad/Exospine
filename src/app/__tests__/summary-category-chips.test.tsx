import { categorySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';

import { FULL_PERSON, OLD_PERSON, WITH_STUDIO } from './helpers/category-picker';
import { chipsAre, noShowAll, pressedAre, showAll, spent } from './helpers/summary-category-chips';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  startSummaryDay();
});
afterEach(endSummaryDay);

const OLD_NAMES = [
  'Groceries',
  'Dining Out',
  'Transport',
  'Housing',
  'Utilities',
  'Health',
  'Shopping',
  'Entertainment',
  'Other Expense',
  'Salary',
  'Business Income',
  'Other Income',
];

const BEFORE_BUSINESS = [
  'Groceries',
  'Dining Out',
  'Bills and Utilities',
  'Housing',
  'Health',
  'Car',
  'Shopping',
  'Other Expense',
  'House and Garden',
  'Personal Care',
  'Clothing',
  'Transport',
  'Travel',
  'Entertainment',
  'Hobbies and Sports',
  'Children',
  'Pets',
  'Education',
  'Gifts and Giving',
  'Insurance',
  'Bank, Tax and Legal',
];
const AFTER_BUSINESS = [
  'Salary',
  'Pension and Retirement',
  'Government Benefits',
  'Business Income',
  'Savings and Investments',
  'Rental Income',
  'Family and Gifts',
  'Other Income',
];

const USED_THREE = [
  ...spent('cat-health', 1100),
  ...spent('cat-pets', 4000, { sub: 'cat-pets-vet' }),
  ...spent('cat-salary', 50000),
];

const extra = (id: string, name: string, over = {}) =>
  testCategory({ id: id as CategoryId, name, sortOrder: 12, ...over });

describe('Which Category chips the Summary report shows', () => {
  it('shows all 12 and no button; Subcategories and an unused archived one do not count (R21)', async () => {
    openSummary('/reports/summary', [
      ...OLD_PERSON,
      ...categorySeed([
        extra('cat-cafe', 'Cafes', { parentId: 'cat-groceries' as CategoryId }),
        extra('cat-gone', 'Ancient', { isArchived: true }),
      ]),
      ...spent('cat-groceries', 700),
    ]);
    await chipsAre(['All categories', ...OLD_NAMES]);
    noShowAll();
  });

  it('shows only the used ones and a button once there are 13 (R21)', async () => {
    const { user } = openSummary('/reports/summary', [
      ...OLD_PERSON,
      ...categorySeed([extra('cat-boats', 'Boats')]),
      ...spent('cat-groceries', 700),
      ...spent('cat-housing', 90000),
      ...spent('cat-salary', 50000),
    ]);
    await chipsAre(['All categories', 'Groceries', 'Housing', 'Salary']);
    await user.click(await showAll(13));
    // The list has the Expense Categories first, so an own one of that Kind closes that part.
    await chipsAre(['All categories', ...OLD_NAMES.toSpliced(9, 0, 'Boats')]);
  });

  it('shows the used ones in list order, one used only through a Subcategory, and opens all without Business Costs (R21, R22)', async () => {
    const { user } = openSummary('/reports/summary', [...FULL_PERSON, ...USED_THREE]);
    await chipsAre(['All categories', 'Health', 'Pets', 'Salary']);
    await user.click(await showAll(29));
    await chipsAre(['All categories', ...BEFORE_BUSINESS, ...AFTER_BUSINESS]);
  });

  it('counts and shows Business Costs for a person with a business Book (R21, R22)', async () => {
    const { user } = openSummary('/reports/summary', [
      ...FULL_PERSON,
      ...WITH_STUDIO,
      ...USED_THREE,
    ]);
    await chipsAre(['All categories', 'Health', 'Pets', 'Salary']);
    await user.click(await showAll(30));
    await chipsAre(['All categories', ...BEFORE_BUSINESS, 'Business Costs', ...AFTER_BUSINESS]);
  });

  it('counts and shows Business Costs without a business Book once an Entry used it (R22)', async () => {
    const { user } = openSummary('/reports/summary', [
      ...FULL_PERSON,
      ...USED_THREE,
      ...spent('cat-business-costs', 1900),
    ]);
    await chipsAre(['All categories', 'Health', 'Pets', 'Business Costs', 'Salary']);
    await user.click(await showAll(30));
    await chipsAre(['All categories', ...BEFORE_BUSINESS, 'Business Costs', ...AFTER_BUSINESS]);
  });

  it('shows a chosen Business Costs, pressed and counted, without a business Book or an Entry (R21, R22)', async () => {
    openSummary('/reports/summary?categories=cat-business-costs', [...FULL_PERSON, ...USED_THREE]);
    await chipsAre(['All categories', 'Health', 'Pets', 'Business Costs', 'Salary']);
    await pressedAre(['Business Costs']);
    await showAll(30);
  });

  it('shows the used ones of the period on screen and keeps a chosen one without Entries there, pressed (R21)', async () => {
    const { router } = openSummary('/reports/summary?categories=cat-groceries', [
      ...FULL_PERSON,
      ...spent('cat-groceries', 700),
      ...spent('cat-health', 1100, { on: '2026-11-10' }),
      ...spent('cat-pets', 4000, { on: '2026-11-11' }),
      ...spent('cat-travel', 9900),
    ]);
    await chipsAre(['All categories', 'Groceries', 'Travel']);
    await router.navigate('/reports/summary?period=2026-11&categories=cat-groceries');
    await chipsAre(['All categories', 'Groceries', 'Health', 'Pets']);
    await pressedAre(['Groceries']);
  });
});
