/** Which rows "Watch categories" shows and counts (#988, R19 and R22). */
import type { Statement } from '@/db';
import { categorySeed, entrySeed, testCategory, testEntry } from '@/db/testing';
import type { CategoryId, CivilDate, EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  FOOD,
  openHistory,
  openWatch,
  picked,
  stored,
  watchButton,
  watching,
} from './helpers/budget-watch';
import { FULL_PERSON, onToday, WITH_STUDIO } from './helpers/category-picker';
import { pressWhenReadsFail } from './helpers/press-when-reads-fail';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const PETS = 'cat-pets' as CategoryId;

describe('Watch categories: what the search finds (R19)', () => {
  it('counts one, several and none, and never a row that only shows as ticked (R19)', async () => {
    const app = openHistory(FULL_PERSON);
    const dialog = await openWatch(app);
    await dialog.type('automobile');
    expect(dialog.status()).toBe('1 category found');
    await dialog.toggle('Car');
    await dialog.type('drinks');
    expect(dialog.rows()).toEqual(['Groceries', 'Dining Out', 'Car']);
    expect(dialog.status()).toBe('2 categories found');
    await dialog.type('zzzz');
    expect(dialog.rows()).toEqual(['Car']);
    expect(dialog.status()).toBe('No categories found');
  });

  it('saves nothing and stays open on Enter in the field (R19)', async () => {
    const app = openHistory(FULL_PERSON);
    const dialog = await openWatch(app);
    await dialog.type('automobile');
    await dialog.toggle('Car');
    await app.user.type(dialog.field(), '{Enter}');
    expect(screen.getByRole('dialog', { name: 'Watch categories' })).toBeVisible();
    expect(dialog.ticked()).toEqual(['Car']);
    expect(await stored(app)).toEqual([]);
  });

  // The person's own words: those of a ready-made Subcategory lead to its Category anyway (R11).
  it('finds a Category by an active Subcategory, not by an archived one (R19)', async () => {
    const app = openHistory(
      FULL_PERSON,
      ...categorySeed([
        testCategory({ id: 'own-active' as CategoryId, name: 'Zorbing', parentId: PETS }),
        testCategory({
          id: 'own-archived' as CategoryId,
          name: 'Quokka',
          parentId: PETS,
          isArchived: true,
        }),
      ]),
    );
    const dialog = await openWatch(app);
    await dialog.type('zorbing');
    expect(dialog.rows()).toEqual(['Pets']);
    await dialog.type('quokka');
    expect(dialog.rows()).toEqual([]);
    expect(dialog.status()).toBe('No categories found');
  });
});

/** An Entry of Business Costs from long before the last 12 months. */
const oldUse = (sub: string | null): readonly Statement[] =>
  entrySeed([
    testEntry({
      id: 'old-use' as EntryId,
      categoryId: 'cat-business-costs' as CategoryId,
      subcategoryId: sub as CategoryId | null,
      occurredOn: '2019-03-01' as CivilDate,
    }),
  ]);

const LIMIT: Statement = {
  sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
    VALUES ('food', 'cat-business-costs', 5000, NULL, 0)`,
  params: [],
};

describe('Watch categories: Business Costs (R22)', () => {
  it('has no row without a business Book, while Other Expense has one (R22)', async () => {
    const app = openHistory(FULL_PERSON);
    const dialog = await openWatch(app);
    expect(dialog.rows()).toContain('Other Expense');
    expect(dialog.rows()).not.toContain('Business Costs');
    await dialog.type('marketing');
    expect(dialog.rows()).toEqual([]);
    expect(dialog.status()).toBe('No categories found');
  });

  it.each([
    ['an old Entry used it', oldUse(null)],
    ['an old Entry used a Subcategory of it', oldUse('cat-business-costs-advertising')],
    ['it has a limit in this Budget', [LIMIT]],
    ['it is picked in this Budget', [picked('cat-business-costs')]],
    ['a Subcategory of it is picked', [picked('cat-business-costs-advertising')]],
    ['there is a business Book', WITH_STUDIO],
  ])('has a row that the search finds when %s (R22)', async (_, more) => {
    const app = openHistory(FULL_PERSON, ...more);
    const dialog = await openWatch(app);
    expect(dialog.rows()).toContain('Business Costs');
    await dialog.type('marketing');
    expect(dialog.rows()).toEqual(['Business Costs']);
    expect(dialog.status()).toBe('1 category found');
  });

  it('opens, with Business Costs, when the use and the limits cannot be read (R22)', async () => {
    await pressWhenReadsFail('/plan/budgets/food/history', [...FULL_PERSON, FOOD], watchButton);
    const name = 'Watch categories';
    const dialog = await screen.findByRole('dialog', { name }, { timeout: 10_000 });
    expect(within(dialog).getByRole('checkbox', { name: 'Car' })).toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: 'Business Costs' })).toBeInTheDocument();
  }, 20_000);

  it('stays watched when it was watched already and another tick is added (R22)', async () => {
    const app = openHistory(FULL_PERSON, watching('cat-business-costs'));
    const dialog = await openWatch(app, 1);
    expect(dialog.ticked()).toEqual(['Business Costs']);
    await dialog.type('automobile');
    await dialog.toggle('Car');
    await dialog.done();

    await watchButton(2);
    await waitFor(async () => {
      expect(await stored(app)).toEqual(['cat-business-costs', 'cat-car']);
    });
    app.reload();
    const again = await openWatch(app, 2);
    expect(again.ticked()).toEqual(['Car', 'Business Costs']);
  });
});
