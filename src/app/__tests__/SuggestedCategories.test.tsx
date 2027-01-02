import type { Statement } from '@/db';
import { bookSeed, testBook } from '@/db/testing';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';
import {
  addButton,
  box,
  boxesIn,
  expectOff,
  labelsOf,
  newRow,
  noBox,
  openSubs,
  own,
  owned,
  ownRow,
  PATH,
  PET_SUBS,
  subBox,
  tickedIn,
} from './helpers/suggested-page';

function open(extra: readonly Statement[] = []) {
  const user = userEvent.setup();
  renderApp({ path: PATH, seed: [...ONBOARDED, ...extra] });
  return user;
}

describe('R26 the way to "Suggested categories"', () => {
  it('is reached from Settings, Categories, and reads its title and hint', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings', seed: ONBOARDED });
    await user.click(await screen.findByRole('link', { name: /Manage Categories/ }));
    await user.click(await screen.findByRole('link', { name: 'Suggested categories' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Suggested categories' }),
    ).toBeVisible();
    expect(
      screen.getByText('Pick what you want to add. Nothing is added until you press Add.'),
    ).toBeVisible();
  });

  it('shows nothing ticked and "Add" off', async () => {
    open();
    await newRow('Pets');
    for (const input of screen.getAllByRole('checkbox')) expect(input).not.toBeChecked();
    expect(addButton()).toHaveTextContent(/^Add$/);
    expectOff(addButton());
  });
});

describe('R27 choosing Categories and Subcategories', () => {
  it('opens the 7 Subcategories of Pets and moves the focus to the first', async () => {
    const user = open();
    const row = await newRow('Pets');
    expect(within(row).queryByRole('checkbox', { name: 'Vet' })).not.toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Show 7 subcategories' })).toBeVisible();

    const group = await openSubs(user, row, 'Pets');

    expect(labelsOf(group)).toEqual(PET_SUBS);
    expect(boxesIn(group)[0]).toHaveFocus();
  });

  it('ticks all Subcategories with their Category, and unticks them with it', async () => {
    const user = open();
    const row = await newRow('Pets');
    const group = await openSubs(user, row, 'Pets');

    await user.click(box('Pets'));
    expect(tickedIn(group)).toEqual(PET_SUBS);

    await user.click(box('Pets'));
    expect(tickedIn(group)).toEqual([]);
    expectOff(addButton());
  });

  it('lets one Subcategory be unticked while its Category stays ticked', async () => {
    const user = open();
    const group = await openSubs(user, await newRow('Pets'), 'Pets');
    await user.click(box('Pets'));

    await user.click(subBox(group, 'Vet'));

    expect(box('Pets')).toBeChecked();
    expect(tickedIn(group)).toEqual(PET_SUBS.filter((name) => name !== 'Vet'));
    expect(addButton()).toHaveTextContent(/^Add 1 category and 6 subcategories$/);
  });

  it('ticks the Category when one of its Subcategories is ticked', async () => {
    const user = open();
    const group = await openSubs(user, await newRow('Pets'), 'Pets');

    await user.click(subBox(group, 'Vet'));

    expect(box('Pets')).toBeChecked();
    expect(tickedIn(group)).toEqual(['Vet']);
    expect(addButton()).toHaveTextContent(/^Add 1 category and 1 subcategory$/);
  });
});

describe('R28 a Category the person already has', () => {
  it('offers "In your category Pets" with no check box for Pets and only what is missing', async () => {
    const user = open(
      owned(own('x-pets', 'Pets'), own('x-vet', 'Vet', { parentId: own('x-pets', 'Pets').id })),
    );
    const row = await ownRow('Pets');
    expect(noBox('Pets')).not.toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Show 6 subcategories' })).toBeVisible();

    const group = await openSubs(user, row, 'Pets');

    expect(labelsOf(group)).toEqual(PET_SUBS.filter((name) => name !== 'Vet'));
  });
});

describe('R29 a Category that is not offered', () => {
  it.each([
    ['Travel', { isArchived: true }, 'You have this one in Archived.'],
    ['Clothing', { kind: 'income' as const }, 'You have an income category with this name.'],
    ['Rental Income', {}, 'You have an expense category with this name.'],
  ])('shows the reason in place of the check box for %s', async (name, over, reason) => {
    open(owned(own('x-own', name, over)));
    const row = (await screen.findByText(reason)).closest('li') as HTMLElement;
    expect(row).toHaveTextContent(name);
    expect(within(row).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(noBox(name)).not.toBeInTheDocument();
  });
});

describe('R30 Business Costs', () => {
  it('is offered with its 20 Subcategories when there is an active business Book', async () => {
    open(bookSeed([testBook()]));
    const row = await newRow('Business Costs');
    expect(within(row).getByRole('button', { name: 'Show 20 subcategories' })).toBeVisible();
  });

  it.each([
    ['there is no business Book', []],
    [
      'the only business Book is archived',
      [...bookSeed([testBook()]), { sql: "UPDATE books SET is_archived = 1 WHERE id = 'book-1'" }],
    ],
  ])('is not offered when %s', async (_, extra) => {
    open(extra);
    await newRow('Pets');
    expect(screen.queryByText('Business Costs')).not.toBeInTheDocument();
  });
});

describe('R31 the words of the Add button', () => {
  it('reads "Add 3 categories and 14 subcategories"', async () => {
    const user = open();
    await newRow('Pets');
    for (const name of ['Personal Care', 'Clothing', 'Insurance']) await user.click(box(name));
    const group = await openSubs(user, await newRow('Insurance'), 'Insurance');

    await user.click(subBox(group, 'Other insurance'));

    expect(addButton()).toHaveTextContent(/^Add 3 categories and 14 subcategories$/);
  });

  it('reads "Add 1 category" when a Category is ticked without Subcategories', async () => {
    const user = open();
    const row = await newRow('Insurance');
    const group = await openSubs(user, row, 'Insurance');
    await user.click(box('Insurance'));

    for (const input of boxesIn(group)) await user.click(input);

    expect(box('Insurance')).toBeChecked();
    expect(addButton()).toHaveTextContent(/^Add 1 category$/);
  });

  it('reads "Add 1 subcategory" for one Subcategory of an own Category', async () => {
    const user = open();
    const group = await openSubs(user, await ownRow('Groceries'), 'Groceries');

    await user.click(subBox(group, 'Bakery'));

    expect(addButton()).toHaveTextContent(/^Add 1 subcategory$/);
  });
});
