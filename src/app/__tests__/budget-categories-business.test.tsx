/** Business Costs in a Budget's Categories, and a person with the old 12 (R20, R22, #988). */
import type { Statement } from '@/db';
import { entrySeed } from '@/db/testing';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  categoryIds,
  editor,
  ENTRIES,
  limitOn,
  listShown,
  openNew,
  openStored,
  pickMode,
  picks,
  rename,
  save,
  spending,
  spentStays,
  stored,
  toggle,
  trip,
  type,
} from './helpers/budget-categories';
import { FULL_PERSON, OLD_PERSON, onToday, WITH_STUDIO } from './helpers/category-picker';
import { pressWhenReadsFail } from './helpers/press-when-reads-fail';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const COSTS = 'cat-business-costs';
const STOCK = 'cat-business-costs-stock-to-sell';
const LONG_AGO = '2025-01-15';

const openList = async (...more: readonly Statement[]) => {
  const app = await openStored([...FULL_PERSON, trip(), ...more]);
  await pickMode(app, 'All except');
  await listShown();
  return app;
};

describe('Business Costs in the Categories of a Budget (R22)', () => {
  it('has no row and is not found without a business Book, as Pets is (R22)', async () => {
    const app = await openList();
    expect(editor.rows()).toContain('Pets');
    expect(editor.rows()).not.toContain('Business Costs');
    await type(app, 'stock');
    expect(editor.rows()).not.toContain('Business Costs');
    expect(editor.rows()).not.toContain('Stock to sell');
    await type(app, 'pets');
    expect(editor.rows()).toContain('Pets');
  });

  it.each<[string, readonly Statement[]]>([
    ['an old Entry used it', entrySeed([spending(100, COSTS, undefined, LONG_AGO)])],
    ['an old Entry used its Subcategory', entrySeed([spending(100, COSTS, STOCK, LONG_AGO)])],
    ['it has a limit', [limitOn(COSTS)]],
    ['there is a business Book', WITH_STUDIO],
  ])('has its row and is found when %s (R22)', async (_why, more) => {
    const app = await openList(...more);
    expect(editor.rows()).toContain('Business Costs');
    await type(app, 'stock');
    expect(editor.rows()).toContain('Stock to sell');
  });

  it('has its row, and the list comes, when the use and the spending cannot be read (R22)', async () => {
    await pressWhenReadsFail('/plan/budgets/new', FULL_PERSON, () =>
      screen.findByRole('radio', { name: 'Only selected' }),
    );
    const costs = await screen.findByRole(
      'checkbox',
      { name: 'Business Costs' },
      { timeout: 10_000 },
    );
    expect(costs).not.toBeChecked();
    expect(editor.rows()).toContain('Pets');
  }, 20_000);

  it('keeps a picked one: ticked, still there when unticked, stored after a change (R22)', async () => {
    const app = await openStored([
      ...FULL_PERSON,
      trip({ includedCategoryIds: categoryIds(COSTS) }),
    ]);
    await listShown();
    expect(editor.ticked()).toEqual(['Business Costs']);
    await toggle(app, 'Business Costs');
    expect(editor.box('Business Costs')).not.toBeChecked();
    await toggle(app, 'Business Costs');
    await toggle(app, 'Pets');
    await rename(app);
    await save(app);
    expect(await stored(app)).toMatchObject(picks('Only selected', COSTS, 'cat-pets'));
  });
});

describe('The Categories of a Budget with the old 12 (R20)', () => {
  it('lists them as before, and a pick is stored and counted (R20)', async () => {
    const app = await openNew([...OLD_PERSON, ...ENTRIES], 'Only selected');
    expect(editor.rows()).toHaveLength(9);
    expect(editor.queryField()).toBeNull();
    expect(editor.buttons()).toEqual([]);
    await toggle(app, 'Groceries');
    await save(app);
    expect(await stored(app)).toMatchObject(picks('Only selected', 'cat-groceries'));
    // Groceries 64 + Bakery 32.
    await spentStays(app, '$96.00 CAD');
  });
});
