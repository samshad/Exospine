/** Which Subcategory rows a long Category Limits page shows, and when it is long (#988, R20). */
import { categorySeed, testCategory } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, CategoryId, CivilDate } from '@/domain';
import { FULL_LIST } from '@/domain/categories/ready-made/__tests__/people';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  cardRows,
  leaveAndComeBack,
  limits,
  LIMITS_PATH,
  loaded,
  openLimit,
  openLimits,
  row,
  search,
  setLimit,
  showButton,
  shown,
  spent,
  storedLimits,
  waitStored,
} from './helpers/category-limits-search';
import { FULL_PERSON, onToday, openApp, STUDIO, WITH_STUDIO } from './helpers/category-picker';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

describe('Category limits: a Subcategory whose limit is removed (R20)', () => {
  it.each(['with Remove limit', 'by typing 0'])(
    'stays in its place with the focus when removed %s, and Undo gives the amount back (R20)',
    async (way) => {
      // Gas or fuel and Tolls stand above and below Tires.
      const others = { 'cat-car-gas-or-fuel': 100, 'cat-car-tolls': 200, 'cat-pets': 1000 };
      const app = openLimits(FULL_PERSON, ...limits({ ...others, 'cat-car-tires': 4321 }));
      await loaded();
      const remove = async () => {
        const dialog = await openLimit(app, 'Tires');
        if (way === 'by typing 0') {
          await app.user.clear(dialog.getByLabelText('Limit (CAD)'));
          await app.user.type(dialog.getByLabelText('Limit (CAD)'), '0');
          await app.user.click(dialog.getByRole('button', { name: 'Save' }));
        } else {
          await app.user.click(dialog.getByRole('button', { name: 'Remove limit' }));
        }
        await waitStored(app, others);
      };
      const car = (...tires: string[]) => [
        'Car: No limit',
        'Gas or fuel: $1.00 CAD',
        ...tires,
        'Tolls: $2.00 CAD',
      ];
      const stays = car('Tires: No limit');

      await remove();
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(document.activeElement).toBe(row('Tires'));
      });
      expect(cardRows('Car')).toEqual(stays);
      await search(app, 'zzzz');
      expect(shown()).toEqual([]);
      await search(app, '');
      expect(cardRows('Car')).toEqual(stays);

      await app.user.click(await screen.findByRole('button', { name: 'Undo' }));
      await waitStored(app, { ...others, 'cat-car-tires': 4321 });
      await waitFor(() => {
        expect(cardRows('Car')).toEqual(car('Tires: $43.21 CAD'));
      });

      await remove();
      await leaveAndComeBack(app);
      expect(cardRows('Car')).toEqual(car());
      expect(showButton('Car')).toHaveTextContent('Show 11 subcategories');
      expect(await storedLimits(app)).toEqual(others);
    },
  );
});

describe('Category limits: spending (R20)', () => {
  it('shows without a press only a Subcategory with spending that the Budget counts now (R20)', async () => {
    const budget = budgetStatement(
      testBudget({
        id: 'food' as BudgetId,
        startDate: '2026-10-01' as CivilDate,
        excludedCategoryIds: FULL_LIST.filter(
          (category) => category.id === 'cat-travel' || category.parentId === 'cat-travel',
        ).map((category) => category.id),
      }),
    );
    openApp(LIMITS_PATH, [
      ...FULL_PERSON,
      ...WITH_STUDIO,
      budget,
      ...spent('cat-car-parking', 'cat-car', '2027-01-01'),
      ...spent('cat-car-tolls', 'cat-car', '2026-12-31'),
      ...spent('cat-car-car-wash', 'cat-car', '2027-01-01', STUDIO),
      ...spent('cat-travel-flights', 'cat-travel', '2027-01-01'),
      ...limits({ 'cat-pets': 1000 }),
    ]);
    await loaded();

    expect(cardRows('Car')).toEqual(['Car: No limit', 'Parking: No limit']);
    expect(showButton('Car')).toHaveTextContent('Show 12 subcategories');
    expect(cardRows('Pets')).toEqual(['Pets: $10.00 CAD']);
    expect(shown().join()).not.toMatch(/Tolls|Car wash|Flights|Travel:/);
  });
});

/** The expense Budget that counts Groceries, Dining Out and Car of the list, and any own Category. */
const onlyThree = () => {
  const three = ['cat-groceries', 'cat-dining-out', 'cat-car', 'cat-business-costs'];
  return budgetStatement(
    testBudget({
      id: 'food' as BudgetId,
      startDate: '2026-10-01' as CivilDate,
      excludedCategoryIds: FULL_LIST.filter(
        (category) => !three.includes(category.parentId ?? category.id),
      ).map((category) => category.id),
    }),
  );
};

describe('Category limits: when the list is long (R20)', () => {
  it('has no search and keeps the arrows with 30 rows, Business Costs left out (R20)', async () => {
    // 3 main Categories with 7, 7 and 13 Subcategories.
    const app = openApp(LIMITS_PATH, [...FULL_PERSON, onlyThree()]);
    await screen.findByText('Dining Out');
    expect(screen.getAllByRole('button', { name: 'Expand subcategories' })).toHaveLength(3);
    expect(screen.queryByRole('searchbox', { name: 'Search categories' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Show \d+ subcategor/ })).toBeNull();
    expect(screen.queryByText('Business Costs')).toBeNull();
    for (const arrow of screen.getAllByRole('button', { name: 'Expand subcategories' })) {
      await app.user.click(arrow);
    }
    expect(screen.getByText('Bakery')).toBeVisible();
  });

  it('has the search and "Show 7 subcategories" with 31 rows (R20)', async () => {
    const app = openApp(LIMITS_PATH, [
      ...FULL_PERSON,
      ...categorySeed([testCategory({ id: 'own' as CategoryId, name: 'Zorbing' })]),
      onlyThree(),
    ]);
    await loaded();
    expect(shown()).toEqual([
      'Groceries: No limit',
      'Dining Out: No limit',
      'Car: No limit',
      'Zorbing: No limit',
    ]);
    expect(showButton('Groceries')).toHaveTextContent('Show 7 subcategories');
    expect(showButton('Car')).toHaveTextContent('Show 13 subcategories');
    expect(screen.queryByRole('button', { name: 'Expand subcategories' })).toBeNull();
    expect(await storedLimits(app)).toEqual({});
  });
});

describe('Category limits: the button that shows Subcategories (R20)', () => {
  it('brings the rows it names, focuses the first new one, stores nothing, and a limit set there stays (R20)', async () => {
    const before = {
      'cat-pets-pet-food': 500,
      'cat-insurance-life-insurance': 100,
      'cat-insurance-disability-or-illness-insurance': 200,
      'cat-insurance-long-term-care-insurance': 300,
    };
    const app = openLimits(FULL_PERSON, ...limits(before));
    await loaded();
    expect(showButton('Insurance')).toHaveTextContent(/^Show 1 subcategory$/);
    expect(showButton('Pets')).toHaveTextContent('Show 6 subcategories');

    await app.user.click(showButton('Pets'));
    expect(cardRows('Pets')).toEqual([
      'Pets: No limit',
      'Pet food: $5.00 CAD',
      'Vet: No limit',
      'Pet medicine: No limit',
      'Pet insurance: No limit',
      'Grooming: No limit',
      'Boarding and sitting: No limit',
      'Pet supplies: No limit',
    ]);
    await waitFor(() => {
      expect(document.activeElement).toBe(row('Vet'));
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await storedLimits(app)).toEqual(before);

    await setLimit(app, 'Grooming', '45.60');
    await waitStored(app, { ...before, 'cat-pets-grooming': 4560 });
    app.reload();
    await loaded();
    expect(row('Grooming')).toHaveTextContent('$45.60 CAD');
  });
});
