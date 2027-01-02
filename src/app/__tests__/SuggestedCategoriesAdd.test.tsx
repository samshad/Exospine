import type { Statement } from '@/db';
import { createMemoryClient, createMemoryStorage, newPersonSeed } from '@/db/testing';
import type { CurrencyCode } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { keptStart } from './helpers/kept-start';
import { memoryStart, ONBOARDED, ONBOARDING_DONE, renderApp } from './helpers/render-app';
import {
  ADDED_TAIL,
  addButton,
  box,
  expectOff,
  listed,
  newRow,
  noBox,
  NOTHING_LEFT,
  openSubs,
  own,
  OWN_PETS,
  owned,
  ownRow,
  PATH,
  PET_SUBS,
  subBox,
} from './helpers/suggested-page';

const FULL: readonly Statement[] = [...ONBOARDING_DONE, ...newPersonSeed('CAD' as CurrencyCode)];
const underPets = (id: string, name: string, sortOrder: number) =>
  own(id, name, { parentId: own('x-pets', 'Pets').id, sortOrder });
const OWN_SUBS = owned(underPets('x-leash', 'Zed Leash', 0), underPets('x-tag', 'Zed Tag', 1));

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

  it('puts an added Category after the old ones, wherever the ready-made list has it', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ path: PATH, seed: ONBOARDED });
    await newRow('Car');
    await user.click(box('Car'));
    await user.click(addButton());
    expect(await screen.findByText(/^Added 1 category/)).toBeVisible();

    await act(() => router.navigate('/settings/categories'));

    await screen.findByRole('link', { name: 'Car' });
    const names = await listed('Expense');
    expect(names[names.indexOf('Other Expense') + 1]).toBe('Car');
  });

  it('puts an added Subcategory after the ones the person already has', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({
      path: PATH,
      seed: [...ONBOARDED, ...OWN_PETS, ...OWN_SUBS],
    });
    const group = await openSubs(user, await ownRow('Pets'), 'Pets');
    await user.click(subBox(group, 'Pet food'));
    await user.click(addButton());
    expect(await screen.findByText('Added 1 subcategory')).toBeVisible();

    await act(() => router.navigate('/settings/categories'));

    const added = await screen.findByRole('link', { name: 'Pet food' });
    expect((await listed('Expense')).slice(-4)).toEqual([
      'Pets',
      'Zed Leash',
      'Zed Tag',
      'Pet food',
    ]);
    const main = screen.getByRole('link', { name: 'Pets' });
    expect(within(main.closest('li') as HTMLElement).getByRole('link', { name: 'Pet food' })).toBe(
      added,
    );
    expect(added.closest('ul')).not.toBe(main.closest('ul'));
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
    const controlled = controlledStart(ONBOARDED);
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
    const names = await listed('Expense');
    expect(names.filter((name) => name === 'Pets')).toHaveLength(1);
    expect(names.slice(-8)).toEqual(['Pets', ...PET_SUBS]);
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
    const { start } = keptStart(ONBOARDED);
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
