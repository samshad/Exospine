/** Business Costs on a long Category Limits page (#988, R22). */
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { FOOD } from './helpers/budget-watch';
import {
  limits,
  loaded,
  openLimits,
  search,
  shown,
  spent,
  status,
} from './helpers/category-limits-search';
import { FULL_PERSON, onToday, used, WITH_STUDIO } from './helpers/category-picker';
import { pressWhenReadsFail } from './helpers/press-when-reads-fail';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

describe('Category limits: Business Costs (R22)', () => {
  it('has no row and is not found without a business Book, while a neighbour is (R22)', async () => {
    const app = openLimits(FULL_PERSON);
    await loaded();
    expect(shown()).toContain('Other Expense: No limit');
    expect(shown().join()).not.toContain('Business Costs');
    await search(app, 'marketing');
    expect(shown()).toEqual([]);
    expect(status()).toBe('No categories found');
    await search(app, 'veterinary');
    expect(shown()).toEqual(['Pets: No limit', '> Vet: No limit']);
  });

  it('opens, with Business Costs, when the use and the spending cannot be read (R22)', async () => {
    await pressWhenReadsFail('/plan/budgets/food', [...FULL_PERSON, FOOD], () =>
      screen.findByRole('link', { name: /category limits/i }),
    );
    await screen.findByRole('searchbox', { name: 'Search categories' }, { timeout: 10_000 });
    expect(shown()).toContain('Other Expense: No limit');
    expect(shown()).toContain('Business Costs: No limit');
  }, 20_000);

  it.each([
    ['an old Entry used it', used('cat-business-costs', 1, '2019-03-01'), 'No limit'],
    [
      'an old Entry used a Subcategory of it',
      spent('cat-business-costs-advertising', 'cat-business-costs', '2019-03-01'),
      'No limit',
    ],
    ['it has a limit', limits({ 'cat-business-costs': 5000 }), '$50.00 CAD'],
    ['there is a business Book', WITH_STUDIO, 'No limit'],
  ])('has a row that the search finds when %s (R22)', async (_, more, limit) => {
    const app = openLimits(FULL_PERSON, ...more);
    await loaded();
    expect(shown()).toContain(`Business Costs: ${limit}`);
    await search(app, 'marketing');
    expect(shown()).toEqual([`Business Costs: ${limit}`, '> Advertising: No limit']);
    expect(status()).toBe('1 category found');
  });
});
