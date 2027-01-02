/** Enter held on "Show all ..." in the Category choice of the Entry form (R7, R16, #987). */
import { waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { choice, entryForm, FULL_PERSON, onToday, openApp } from './helpers/category-picker';
import { repeatSeveralTimes, stampKeys } from './helpers/held-enter';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();
stampKeys();

async function newEntry() {
  const app = openApp('/entries/new', FULL_PERSON);
  const form = await entryForm();
  return { app, category: choice(form) };
}

const focused = (element: () => HTMLElement) =>
  waitFor(() => {
    expect(element()).toHaveFocus();
  });

describe('Enter held on "Show all ..." (#987)', () => {
  it('after "Show all 15 subcategories" chooses none; a new Enter picks at once (R16)', async () => {
    const { app, category } = await newEntry();
    await app.user.click(category.button('Health'));
    category.subcategory('Show all 15 subcategories').focus();

    await app.user.keyboard('{Enter>}');
    const first = () => category.subcategory('Counselling');
    await focused(first);
    await repeatSeveralTimes();

    expect(category.chosenSubcategory()).toEqual(['No subcategory']);
    expect(first()).toHaveFocus();

    await app.user.keyboard('{/Enter}');
    await app.user.keyboard('{Enter}');

    await waitFor(() => {
      expect(category.chosenSubcategory()).toEqual(['Counselling']);
    });
  });

  it('after "Show all 10 matches" picks none; a new Enter picks at once (R7)', async () => {
    const { app, category } = await newEntry();
    await app.user.type(category.field(), 'insurance');
    category.button('Show all 10 matches').focus();

    await app.user.keyboard('{Enter>}');
    // The 10 matches and "Not sure"; the ninth is the first one that was not there.
    await waitFor(() => {
      expect(category.shown()).toHaveLength(11);
    });
    const name = category.shown()[8] ?? '';
    const [sub, main] = name.split(', in ');
    expect(main).toBeDefined();
    const first = () => category.button(name);
    await focused(first);
    await repeatSeveralTimes();

    expect(category.field()).toHaveValue('insurance');
    expect(category.chosen()).toEqual([]);
    expect(first()).toHaveFocus();

    await app.user.keyboard('{/Enter}');
    await app.user.keyboard('{Enter}');

    await waitFor(() => {
      expect(category.field()).toHaveValue('');
    });
    expect(category.chosen()).toEqual([main]);
    expect(category.chosenSubcategory()).toEqual([sub]);
  });
});
