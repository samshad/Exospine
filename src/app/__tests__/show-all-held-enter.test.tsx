/**
 * An Enter still held when the focus moves (R6, R7, R16, #987): after "Show all ..." in the Entry form,
 * and after a picked match in the Loan editor.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { choice, entryForm, FULL_PERSON, onToday, openApp } from './helpers/category-picker';
import { repeatSeveralTimes, stampKeys } from './helpers/held-enter';
import {
  dialog,
  expectShown,
  INTEREST_UNDER,
  personWith,
  samLoan,
} from './helpers/main-category-only';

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
    // The 10 matches and "Not sure"; no rule says which of them takes the focus.
    const inFocus = () =>
      document.activeElement?.getAttribute('aria-label') ??
      document.activeElement?.textContent ??
      '';
    await waitFor(() => {
      expect(category.shown()).toHaveLength(11);
      expect(inFocus()).toContain(', in ');
      expect(category.shown()).toContain(inFocus());
    });
    const name = inFocus();
    const [sub, main] = name.split(', in ');
    const first = () => category.button(name);
    await repeatSeveralTimes();

    expect(category.field()).toHaveValue('insurance');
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

/** "mortgage" typed under the interest Category of a saved Loan, Enter held on the match. */
async function holdOnMortgage() {
  const app = openApp('/plan/loans/l1/edit', personWith(samLoan('borrowed')), '/plan/loans');
  const form = await dialog('Edit loan');
  await within(form).findByRole('searchbox', { name: 'Search categories' });
  const interest = choice(form, INTEREST_UNDER);
  await app.user.type(interest.field(), 'mortgage');
  interest.button('Mortgage payment, in Housing').focus();

  await app.user.keyboard('{Enter>}');
  await focused(() => interest.button('Housing'));
  await repeatSeveralTimes();
  return { app, form, interest };
}

describe('Enter held on a match under "Count interest and fees under" (#987)', () => {
  it('keeps "Housing" chosen and stores it, also after a Reload (R6, R18)', async () => {
    const { app, form, interest } = await holdOnMortgage();

    expect(interest.chosen()).toEqual(['Housing']);
    expect(interest.button('Housing')).toHaveFocus();

    await app.user.keyboard('{/Enter}');
    await app.user.click(within(form).getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved.');

    expect(await app.query('SELECT interest_category_id FROM loans')).toEqual([
      { interest_category_id: 'cat-housing' },
    ]);
    app.reload('/plan/loans/l1/edit');
    const again = await dialog('Edit loan');
    await within(again).findByRole('searchbox', { name: 'Search categories' });
    expectShown(again, INTEREST_UNDER, 'Housing');
  });

  it('a new Enter on the chosen "Housing" does clear it', async () => {
    const { app, interest } = await holdOnMortgage();

    await app.user.keyboard('{/Enter}');
    await app.user.keyboard('{Enter}');

    await waitFor(() => {
      expect(interest.chosen()).toEqual([]);
    });
  });
});
