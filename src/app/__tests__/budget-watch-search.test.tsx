/** Ticks of "Watch categories" that are found through its search (#988, R19). */
import { entrySeed, testEntry } from '@/db/testing';
import type { CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { openHistory, openWatch, stored, watchButton, watching } from './helpers/budget-watch';
import { FULL_PERSON, OLD_PERSON, onToday, type App } from './helpers/category-picker';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const spent = (category: string, sub: string, cents: number, on: string) =>
  testEntry({
    id: `${sub}-${on}` as EntryId,
    categoryId: category as CategoryId,
    subcategoryId: sub as CategoryId,
    occurredOn: on as CivilDate,
    amount: cents as MinorUnits,
  });

/** Car has 39.00 and Pets 75.00 over the three finished months, October to December. */
const ENTRIES = entrySeed([
  spent('cat-car', 'cat-car-gas-or-fuel', 3000, '2026-10-05'),
  spent('cat-car', 'cat-car-parking', 900, '2026-12-05'),
  spent('cat-pets', 'cat-pets-vet', 6000, '2026-11-05'),
  spent('cat-pets', 'cat-pets-pet-food', 1500, '2026-12-06'),
  spent('cat-groceries', 'cat-groceries-bakery', 9000, '2026-10-07'),
]);

/** The amounts above zero in one column of the Period trend table, smallest first. */
function column(name: string): number[] {
  const table = screen.getByRole('table', { name: 'Period trend' });
  const heads = within(table)
    .getAllByRole('columnheader')
    .map((cell) => cell.textContent);
  const at = heads.indexOf(name);
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => Number((row.children[at]?.textContent ?? '').replace(/[^\d.]/g, '')))
    .filter((amount) => amount > 0)
    .sort((a, b) => a - b);
}

/** The history shows Car and Pets, and no other, each with its own line and amounts. */
async function showsCarAndPets() {
  const list = await screen.findByRole('list', { name: 'Watched categories' });
  await waitFor(() => {
    const cards = within(list).getAllByRole('listitem');
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveTextContent('Caravg spent $13.00 CAD');
    expect(cards[1]).toHaveTextContent('Petsavg spent $25.00 CAD');
  });
  const table = screen.getByRole('table', { name: 'Period trend' });
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent),
  ).toEqual(['Period', 'Spent', 'Car', 'Pets']);
  expect(column('Car')).toEqual([9, 30]);
  expect(column('Pets')).toEqual([15, 60]);
}

/** Opened again, the field is empty and exactly Car and Pets are ticked. */
async function reopensWithCarAndPets(app: App) {
  const again = await openWatch(app, 2);
  expect(again.field()).toHaveValue('');
  expect(again.ticked()).toEqual(['Car', 'Pets']);
  await again.press('Close');
  await again.gone();
}

describe('Watch categories with a search (R19)', () => {
  it('watches exactly the two ticked through two searches, after Reload and Back too (R19)', async () => {
    const app = openHistory(FULL_PERSON, ...ENTRIES);
    const dialog = await openWatch(app);
    await dialog.type('automobile');
    expect(dialog.rows()).toEqual(['Car']);
    await dialog.toggle('Car');
    await dialog.type('vet');
    expect(dialog.rows()).toEqual(['Car', 'Pets']);
    await dialog.toggle('Pets');
    expect(dialog.ticked()).toEqual(['Car', 'Pets']);
    await dialog.done();

    await watchButton(2);
    await showsCarAndPets();
    expect(await stored(app)).toEqual(['cat-car', 'cat-pets']);

    app.reload();
    await showsCarAndPets();
    await reopensWithCarAndPets(app);

    await app.go('/plan/budgets');
    await app.back();
    await showsCarAndPets();
    await reopensWithCarAndPets(app);
    expect(await stored(app)).toEqual(['cat-car', 'cat-pets']);
  });

  it('keeps an unticked row and its focus until the text changes, and saves the other (R19)', async () => {
    const app = openHistory(FULL_PERSON, watching('cat-car', 'cat-pets'));
    const dialog = await openWatch(app, 2);
    await dialog.type('vet');
    expect(dialog.rows()).toEqual(['Car', 'Pets']);
    await dialog.toggle('Car');
    expect(dialog.rows()).toEqual(['Car', 'Pets']);
    expect(dialog.box('Car')).not.toBeChecked();
    expect(dialog.box('Car')).toHaveFocus();
    expect(dialog.status()).toBe('1 category found');
    await app.user.type(dialog.field(), 's');
    expect(dialog.rows()).toEqual(['Pets']);
    await dialog.done();

    await watchButton(1);
    await waitFor(async () => {
      expect(await stored(app)).toEqual(['cat-pets']);
    });
    app.reload();
    const again = await openWatch(app, 1);
    expect(again.ticked()).toEqual(['Pets']);
  });

  it('watches nothing after Clear during a search and Done (R19)', async () => {
    const app = openHistory(FULL_PERSON, watching('cat-car', 'cat-pets'));
    const dialog = await openWatch(app, 2);
    await dialog.type('drinks');
    expect(dialog.ticked()).toEqual(['Car', 'Pets']);
    await dialog.press('Clear');
    await dialog.done();

    await watchButton();
    await waitFor(async () => {
      expect(await stored(app)).toEqual([]);
    });
    app.reload();
    const again = await openWatch(app);
    expect(again.rows()).toContain('Car');
    expect(again.ticked()).toEqual([]);
  });

  it('empties the field on the first Escape, then closes and drops the ticks (R19)', async () => {
    const app = openHistory(FULL_PERSON, watching('cat-pets'));
    const dialog = await openWatch(app, 1);
    await dialog.type('automobile');
    await dialog.toggle('Car');
    await app.user.click(dialog.field());
    await app.user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Watch categories' })).toBeVisible();
    expect(dialog.field()).toHaveValue('');
    expect(dialog.ticked()).toEqual(['Car', 'Pets']);
    await app.user.keyboard('{Escape}');
    await dialog.gone();

    await watchButton(1);
    expect(await stored(app)).toEqual(['cat-pets']);
    const again = await openWatch(app, 1);
    expect(again.ticked()).toEqual(['Pets']);
  });

  it('drops the ticks and the text on Close (R19)', async () => {
    const app = openHistory(FULL_PERSON, watching('cat-pets'));
    const dialog = await openWatch(app, 1);
    await dialog.type('automobile');
    await dialog.toggle('Car');
    await dialog.press('Close');
    await dialog.gone();

    await watchButton(1);
    expect(await stored(app)).toEqual(['cat-pets']);
    const again = await openWatch(app, 1);
    expect(again.field()).toHaveValue('');
    expect(again.ticked()).toEqual(['Pets']);
  });

  it('stores a tick found by a person with the old 12 and shows it after Reload (R19)', async () => {
    const app = openHistory(OLD_PERSON);
    const dialog = await openWatch(app);
    await dialog.type('dentist');
    expect(dialog.rows()).toEqual(['Health']);
    await dialog.toggle('Health');
    await dialog.done();

    await watchButton(1);
    await waitFor(async () => {
      expect(await stored(app)).toEqual(['cat-health']);
    });
    app.reload();
    const list = await screen.findByRole('list', { name: 'Watched categories' });
    expect(within(list).getByRole('listitem')).toHaveTextContent('Health');
    const again = await openWatch(app, 1);
    expect(again.ticked()).toEqual(['Health']);
  });
});
