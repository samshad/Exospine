import type { Statement } from '@/db';
import { createMemoryClient, createMemoryStorage, newPersonSeed } from '@/db/testing';
import type { CurrencyCode } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { memoryStart, ONBOARDED, ONBOARDING_DONE, renderApp } from './helpers/render-app';
import {
  ADDED_TAIL,
  addButton,
  device,
  box,
  expectOff,
  listed,
  newRow,
  noBox,
  NOTHING_LEFT,
  openSubs,
  own,
  owned,
  ownRow,
  PATH,
  subBox,
} from './helpers/suggested-page';

const FULL: readonly Statement[] = [...ONBOARDING_DONE, ...newPersonSeed('CAD' as CurrencyCode)];
const OWN_PETS = owned(own('x-pets', 'Pets'));
const LEASH = own('x-leash', 'Zed Leash', { parentId: own('x-pets', 'Pets').id, sortOrder: 0 });

describe('R31, R32 adding what is ticked', () => {
  it('says how many were added, unticks all, and lists them at the end', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ path: PATH, seed: ONBOARDED });
    await newRow('Pets');
    for (const name of ['Personal Care', 'Clothing', 'Insurance']) await user.click(box(name));
    const group = await openSubs(user, await newRow('Insurance'), 'Insurance');
    await user.click(subBox(group, 'Other insurance'));

    await user.click(addButton());

    expect(await screen.findByText('Added 3 categories and 14 subcategories')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryAllByRole('checkbox', { checked: true })).toEqual([]);
    });
    expect(addButton()).toHaveTextContent(/^Add$/);
    expectOff(addButton());

    await act(() => router.navigate('/settings/categories'));
    await screen.findByRole('link', { name: 'Insurance' });
    expect((await listed('Expense')).slice(-17)).toEqual(ADDED_TAIL);
  });

  it('puts an added Subcategory after the ones the person already has', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({
      path: PATH,
      seed: [...ONBOARDED, ...OWN_PETS, ...owned(LEASH)],
    });
    const group = await openSubs(user, await ownRow('Pets'), 'Pets');
    await user.click(subBox(group, 'Vet'));
    await user.click(addButton());
    expect(await screen.findByText('Added 1 subcategory')).toBeVisible();

    await act(() => router.navigate('/settings/categories'));

    await screen.findByRole('link', { name: 'Vet' });
    expect((await listed('Expense')).slice(-3)).toEqual(['Pets', 'Zed Leash', 'Vet']);
  });
});

describe('R31 nothing left to offer', () => {
  it('says so, with no Add button and no check box', async () => {
    renderApp({ path: PATH, seed: FULL });
    expect(await screen.findByText(NOTHING_LEFT)).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Add/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('says so after the last missing one was added', async () => {
    const user = userEvent.setup();
    renderApp({
      path: PATH,
      seed: [...FULL, { sql: "DELETE FROM categories WHERE id = 'cat-pets-vet'" }],
    });
    const group = await openSubs(user, await ownRow('Pets'), 'Pets');
    await user.click(subBox(group, 'Vet'));

    await user.click(addButton());

    expect(await screen.findByText('Added 1 subcategory')).toBeVisible();
    expect(await screen.findByText(NOTHING_LEFT)).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Add/ })).not.toBeInTheDocument();
  });
});

describe('build plan §9 and §8: failures', () => {
  it('shows the error with Retry after a failed read, never "You already have"', async () => {
    const user = userEvent.setup();
    const controlled = controlledStart(FULL.concat({ sql: 'DELETE FROM categories' }));
    controlled.control.failReads = /FROM categories/;
    renderApp({ path: PATH, start: controlled.start });

    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(screen.queryByText(NOTHING_LEFT)).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    controlled.control.failReads = null;
    await act(() => user.click(retry));

    expect(await screen.findByRole('checkbox', { name: 'Pets' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('keeps the ticks while the save fails, and adds them once when storage recovers', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
    let refuse = false;
    const start = memoryStart(ONBOARDED, createMemoryStorage(), async () => {
      const client = await createMemoryClient();
      return {
        ...client,
        transaction: (statements, options) =>
          refuse ? Promise.reject(new Error('disk full')) : client.transaction(statements, options),
      };
    });
    const { router } = renderApp({ path: PATH, start });
    await newRow('Pets');
    await user.click(box('Pets'));
    refuse = true;

    await user.click(addButton());

    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(box('Pets')).toBeChecked();
    expectOff(addButton());
    expect(screen.queryByText(/^Added /)).not.toBeInTheDocument();

    refuse = false;
    await act(() => vi.advanceTimersByTimeAsync(30_000));

    // Build plan §8 promises the save banner only; the rows are what must be right.
    await waitFor(() => {
      expect(screen.queryByText(/not saved/)).not.toBeInTheDocument();
    });
    expect(noBox('Pets')).not.toBeInTheDocument();
    await act(() => router.navigate('/settings/categories'));
    await screen.findByRole('link', { name: 'Pets' });
    expect((await listed('Expense')).filter((name) => name === 'Pets')).toHaveLength(1);
  });
});

describe('build plan §9: leaving with ticks', () => {
  it('asks nothing on Back, and has forgotten the ticks and stored nothing', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ path: '/settings/categories', seed: ONBOARDED });
    await user.click(await screen.findByRole('link', { name: 'Suggested categories' }));
    await newRow('Pets');
    await user.click(box('Pets'));

    await act(() => router.navigate(-1));

    expect(await listed('Expense')).not.toContain('Pets');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Suggested categories' }));
    await newRow('Pets');
    expect(box('Pets')).not.toBeChecked();
    expectOff(addButton());
  });

  it.each([
    ['with ticks', true],
    ['untouched', false],
  ])('comes back clean from a Reload %s, with nothing stored', async (_, tick) => {
    const user = userEvent.setup();
    const start = device(ONBOARDED);
    const first = renderApp({ path: PATH, historyKey: `reload-${String(tick)}`, start });
    await newRow('Pets');
    if (tick) await user.click(box('Pets'));
    first.unmount();

    const { router } = renderApp({ path: PATH, historyKey: `reload-${String(tick)}`, start });

    await newRow('Pets');
    expect(box('Pets')).not.toBeChecked();
    expect(addButton()).toHaveTextContent(/^Add$/);
    expectOff(addButton());
    await act(() => router.navigate('/settings/categories'));
    expect(await listed('Expense')).not.toContain('Pets');
  });
});

describe('build plan §8 and R27: another Device deletes a Category under open ticks', () => {
  it('adds and counts only the rest, nothing for the deleted Category', async () => {
    const user = userEvent.setup();
    const controlled = controlledStart([...ONBOARDED, ...OWN_PETS]);
    const { router } = renderApp({ path: PATH, start: controlled.start });
    const group = await openSubs(user, await ownRow('Pets'), 'Pets');
    await user.click(subBox(group, 'Vet'));
    await user.click(box('Clothing'));
    expect(addButton()).toHaveTextContent(/^Add 1 category and 7 subcategories$/);

    await act(() =>
      controlled.write([
        { sql: "DELETE FROM categories WHERE id = 'x-pets'" },
        {
          sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
                VALUES ('m-pets', 'categories', 'x-pets', 5, 5, 5)`,
        },
      ]),
    );
    // Coming back to the window reads again what is shown.
    act(() => {
      window.dispatchEvent(new Event('visibilitychange'));
    });

    // Pets is offered as new; the group the person had opened stays open.
    const pets = await newRow('Pets');
    expect(box('Pets')).not.toBeChecked();
    expect(subBox(within(pets).getByRole('group'), 'Vet')).not.toBeChecked();
    expect(addButton()).toHaveTextContent(/^Add 1 category and 6 subcategories$/);

    await user.click(addButton());

    expect(await screen.findByText('Added 1 category and 6 subcategories')).toBeVisible();
    await act(() => router.navigate('/settings/categories'));
    const names = await listed('Expense');
    expect(names).toContain('Clothing');
    expect(names).not.toContain('Pets');
    expect(names).not.toContain('Vet');
  });
});
