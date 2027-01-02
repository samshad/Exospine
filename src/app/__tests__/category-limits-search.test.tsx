/** A limit set through the search of a long Category Limits page is stored for its Category (#988). */
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  allocated,
  field,
  leaveAndComeBack,
  limits,
  LIMITS_PATH,
  loaded,
  openLimits,
  removeLimit,
  row,
  search,
  setLimit,
  shown,
  status,
  storedLimits,
  waitStored,
} from './helpers/category-limits-search';
import { FULL_PERSON, onToday } from './helpers/category-picker';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const HAIRCUT = 'cat-personal-care-haircut-and-salon';

describe('Category limits: a limit typed for a Category found by the search (R20)', () => {
  it('is stored for exactly that Category with that amount, and stays after Reload and Back (R20)', async () => {
    const app = openLimits(FULL_PERSON);
    await loaded();

    await search(app, 'automobile');
    await setLimit(app, 'Car', '123.45');
    await search(app, 'barber');
    await setLimit(app, 'Haircut and salon', '67.80');
    await waitStored(app, { 'cat-car': 12345, [HAIRCUT]: 6780 });

    for (const way of ['Reload', 'Back']) {
      if (way === 'Reload') app.reload();
      else await leaveAndComeBack(app);
      await loaded();
      expect(field()).toHaveValue('');
      expect(row('Car')).toHaveTextContent('$123.45 CAD');
      expect(row('Haircut and salon')).toHaveTextContent('$67.80 CAD');
      expect(shown().filter((text) => text.includes('$'))).toHaveLength(2);
    }
    expect(await storedLimits(app)).toEqual({ 'cat-car': 12345, [HAIRCUT]: 6780 });
  });

  it('changes that one stored limit and no other, with all of them visible (R20)', async () => {
    const before = {
      'cat-pets': 1000,
      'cat-car-tires': 7000,
      'cat-gifts-and-giving-charity': 2500,
    };
    const app = openLimits(FULL_PERSON, ...limits(before));
    await loaded();
    expect(row('Pets')).toHaveTextContent('$10.00 CAD');
    expect(row('Tires')).toHaveTextContent('$70.00 CAD');
    expect(row('Charity')).toHaveTextContent('$25.00 CAD');

    await search(app, 'tyres');
    await setLimit(app, 'Tires', '99');
    await waitStored(app, { ...before, 'cat-car-tires': 9900 });

    await search(app, '');
    expect(row('Pets')).toHaveTextContent('$10.00 CAD');
    expect(row('Tires')).toHaveTextContent('$99.00 CAD');
    expect(row('Charity')).toHaveTextContent('$25.00 CAD');
  });

  it('stores the typed amount for its own Category when the search text changes at once (R20)', async () => {
    const app = openLimits(FULL_PERSON);
    await loaded();

    await search(app, 'veterinary');
    await setLimit(app, 'Vet', '12');
    await search(app, 'tyres');

    await waitStored(app, { 'cat-pets-vet': 1200 });
    expect(shown()).toEqual(['Car: No limit', '> Tires: No limit']);
    await search(app, '');
    expect(row('Vet')).toHaveTextContent('$12.00 CAD');
    expect(row('Car')).toHaveTextContent('No limit');
    expect(shown().filter((text) => text.includes('$'))).toHaveLength(1);
  });

  it('puts a removed limit back on its own Category when Undo comes after another search (R20)', async () => {
    const before = { 'cat-pets-vet': 1200, 'cat-car-tires': 7000 };
    const app = openLimits(FULL_PERSON, ...limits(before));
    await loaded();

    await search(app, 'veterinary');
    await removeLimit(app, 'Vet');
    await search(app, 'tyres');
    await waitStored(app, { 'cat-car-tires': 7000 });
    await app.user.click(await screen.findByRole('button', { name: 'Undo' }));

    await waitStored(app, before);
    expect(row('Tires')).toHaveTextContent('$70.00 CAD');
  });

  it('keeps counting the limits that a search hides, in the total and in the warning (R20)', async () => {
    // Main Categories: 300 + 250 + 100 = 650 of 600. Under Pets: 200 + 150 = 350 of 300.
    const app = openLimits(
      FULL_PERSON,
      ...limits({
        'cat-pets': 30000,
        'cat-car': 25000,
        'cat-travel': 10000,
        'cat-pets-vet': 20000,
        'cat-pets-pet-food': 15000,
        'cat-car-tires': 7000,
      }),
    );
    await loaded();
    const total = '$650.00 CAD / $600.00 CAD';
    const warning = 'Subcategory limits are over this limit';
    expect(allocated()).toHaveTextContent(total);
    expect(allocated()).toHaveClass('text-destructive');
    expect(screen.getAllByText(warning)).toHaveLength(1);

    expect(shown()).toContain('Pets: $300.00 CAD');
    // Vet alone is under the limit of Pets, so the warning also counts Pet food.
    await search(app, 'veterinary');
    expect(allocated()).toHaveTextContent(total);
    expect(screen.getAllByText(warning)).toHaveLength(1);
    await search(app, 'tyres');
    expect(shown()).not.toContain('Pets: $300.00 CAD');
    expect(allocated()).toHaveTextContent(total);
    await search(app, 'zzzz');
    expect(shown()).toEqual([]);
    expect(allocated()).toHaveTextContent(total);

    await search(app, '');
    expect(allocated()).toHaveTextContent(total);
    expect(screen.getAllByText(warning)).toHaveLength(1);
  });
});

describe('Category limits: the field "Search categories" (R20)', () => {
  it('says one, several or none found (R20)', async () => {
    const app = openLimits(FULL_PERSON);
    await loaded();
    await search(app, 'tyres');
    expect(status()).toBe('1 category found');
    await search(app, 'veterinary');
    expect(status()).toBe('1 category found');
    await search(app, 'vet');
    expect(status()).toBe('2 categories found');
    await search(app, 'zzzz');
    expect(status()).toBe('No categories found');
    expect(shown()).toEqual([]);
  });

  it('stores nothing on Enter, and Escape empties it and keeps the page (R20)', async () => {
    const app = openLimits(FULL_PERSON, ...limits({ 'cat-pets': 1000 }));
    await loaded();
    await search(app, 'tyres');
    await app.user.type(field(), '{Enter}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(field()).toHaveValue('tyres');

    await app.user.type(field(), '{Escape}');
    await waitFor(() => {
      expect(field()).toHaveValue('');
    });
    expect(app.path()).toBe(LIMITS_PATH);
    expect(row('Pets')).toHaveTextContent('$10.00 CAD');
    expect(await storedLimits(app)).toEqual({ 'cat-pets': 1000 });
  });
});
