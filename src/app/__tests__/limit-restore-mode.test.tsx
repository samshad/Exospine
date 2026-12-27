/** A Category Limit that comes back after its Budget changed mode (#700). */
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  COFFEE,
  deleteCategory,
  dialogDraft,
  FOOD,
  limitRow,
  openPlan,
  PETS,
  restore,
  stored,
  switchTo,
  type Way,
} from './helpers/limit-restore';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const row = (category_id: string, limit_amount: number | null, limit_share: number | null) => ({
  category_id,
  limit_amount,
  limit_share,
});

async function awayAndSwitched(mode: 'Amount' | 'Percent', way: Way) {
  const app =
    mode === 'Percent'
      ? await openPlan({}, [limitRow(PETS, 30000, null)])
      : await openPlan({ limitMode: 'percentage' }, [limitRow(PETS, null, 7500)]);
  await deleteCategory(app, PETS);
  await switchTo(app, mode);
  await restore(app, way, 'Zed Pets');
  return app;
}

describe.each(['Undo', 'Recently Deleted'] as const)('restored by %s', (way) => {
  it('Amount to Percent: 300.00 comes back as 75%', async () => {
    const app = await awayAndSwitched('Percent', way);
    expect(await stored(app)).toEqual([row(PETS, null, 7500)]);
    await app.go('/plan/budgets/b-1/limits');
    await screen.findByRole('heading', { name: 'Category limits' });
    await app.settle();
    expect((await dialogDraft(app, /Zed Pets/)).draft).toBe('75');
  });

  it('Percent to Amount: 75% comes back as 300.00', async () => {
    const app = await awayAndSwitched('Amount', way);
    expect(await stored(app)).toEqual([row(PETS, 30000, null)]);
    await app.go('/plan/budgets/b-1/limits');
    await screen.findByRole('heading', { name: 'Category limits' });
    await app.settle();
    expect((await dialogDraft(app, /Zed Pets/)).draft).toBe('300.00');
  });
});

it('Percent to Amount: opening the restored limit and pressing Save keeps it', async () => {
  const app = await awayAndSwitched('Amount', 'Undo');
  await app.go('/plan/budgets/b-1/limits');
  const { dialog } = await dialogDraft(app, /Zed Pets/);
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  await app.settle();
  expect(await stored(app)).toEqual([row(PETS, 30000, null)]);
});

// A main Category with a Subcategory cannot be deleted, so only the Subcategory can come back.
describe.each([
  {
    mode: 'Percent' as const,
    overrides: {},
    seed: [limitRow(FOOD, 20000, null), limitRow(COFFEE, 5000, null)],
    expected: [row(COFFEE, null, 2500), row(FOOD, null, 5000)],
  },
  {
    mode: 'Amount' as const,
    overrides: { limitMode: 'percentage' as const },
    seed: [limitRow(FOOD, null, 5000), limitRow(COFFEE, null, 2500)],
    expected: [row(COFFEE, 5000, null), row(FOOD, 20000, null)],
  },
])('a Subcategory under a limited main Category, switched to $mode', (c) => {
  it('brings its limit back in the form of the mode', async () => {
    const app = await openPlan(c.overrides, c.seed);
    await deleteCategory(app, COFFEE);
    await switchTo(app, c.mode);
    await restore(app, 'Recently Deleted', 'Zed Coffee');
    expect(await stored(app)).toEqual(c.expected);
  });
});

it('brings the limit back the same as one that stayed after the Budget went to USD', async () => {
  const app = await openPlan({}, [limitRow(PETS, 30000, null), limitRow(FOOD, 30000, null)]);
  await deleteCategory(app, PETS);
  await app.go('/plan/budgets/b-1/edit');
  await app.user.click(await screen.findByRole('radio', { name: 'USD' }));
  await app.user.click(screen.getByRole('button', { name: /^Save$/ }));
  await screen.findByText('Saved.');
  await app.settle();
  await restore(app, 'Recently Deleted', 'Zed Pets');
  expect((await stored(app)).map((r) => r.limit_amount)).toEqual([30000, 30000]);
});
