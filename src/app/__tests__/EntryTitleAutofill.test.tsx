import { savedTitleSeed, testEntry, entrySeed, testSavedTitle } from '@/db/testing';
import { setAutoAddTitlesStatement } from '@/db/repositories/settings-repository';
import { type CategoryId, type SavedTitleId, utcMillis } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const STORE = testSavedTitle();
const BUS = testSavedTitle({
  id: 'title-2' as SavedTitleId,
  pattern: 'Bus Pass',
  categoryId: 'cat-transport' as CategoryId,
});
const PAYCHEQUE = testSavedTitle({
  id: 'title-3' as SavedTitleId,
  pattern: 'Paycheque',
  categoryId: 'cat-salary' as CategoryId,
});
const SEED = [...ONBOARDED, ...savedTitleSeed([STORE, BUS, PAYCHEQUE])];

async function openNew(seed = SEED) {
  renderApp({ path: '/entries/new', seed });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  return { user, dialog };
}

const pressed = (dialog: HTMLElement, name: string) =>
  within(dialog).getByRole('button', { name }).getAttribute('aria-pressed') === 'true';

describe('Title auto-fill', () => {
  it('fills the Category from a Saved Title and offers suggestions as you type', async () => {
    const { user, dialog } = await openNew();
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Corner');
    await user.click(await within(dialog).findByRole('button', { name: 'Corner Store' }));
    expect(within(dialog).getByLabelText('Title (optional)')).toHaveValue('Corner Store');
    expect(pressed(dialog, 'Groceries')).toBe(true);
  });

  it('refills a Category it filled, but never one the person picked', async () => {
    const { user, dialog } = await openNew();
    const title = within(dialog).getByLabelText('Title (optional)');
    await user.type(title, 'Corner Store');
    expect(pressed(dialog, 'Groceries')).toBe(true);
    await user.clear(title);
    await user.type(title, 'Bus Pass');
    expect(pressed(dialog, 'Transport')).toBe(true);
    await user.click(within(dialog).getByRole('button', { name: 'Dining Out' }));
    await user.clear(title);
    await user.type(title, 'Corner Store');
    expect(pressed(dialog, 'Dining Out')).toBe(true);
    expect(pressed(dialog, 'Groceries')).toBe(false);
  });

  it("uses only Saved Titles of the mode's Kind", async () => {
    const { user, dialog } = await openNew();
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Paycheque');
    expect(within(dialog).queryByRole('button', { name: 'Salary' })).not.toBeInTheDocument();
    expect(pressed(dialog, 'Groceries')).toBe(false);
    expect(within(dialog).queryByRole('button', { name: 'Paycheque' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('tab', { name: 'Income' }));
    await user.clear(within(dialog).getByLabelText('Title (optional)'));
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Paycheque');
    expect(pressed(dialog, 'Salary')).toBe(true);
  });

  it('on an existing Entry fills only after the title is changed', async () => {
    const entry = testEntry({
      title: 'Corner Store',
      categoryId: 'cat-transport' as CategoryId,
    });
    renderApp({ path: '/entries', seed: [...SEED, ...entrySeed([entry])] });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: /Corner Store/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Amount');
    expect(pressed(dialog, 'Transport')).toBe(true);
    await user.type(within(dialog).getByLabelText('Title (optional)'), 's');
    expect(pressed(dialog, 'Transport')).toBe(true);
    const title = within(dialog).getByLabelText('Title (optional)');
    await user.clear(title);
    await user.type(title, 'Bus Pass');
    expect(pressed(dialog, 'Transport')).toBe(true);
    await user.clear(title);
    await user.type(title, 'Corner Store');
    expect(pressed(dialog, 'Transport')).toBe(true);
  });

  it('learns a new Saved Title on save when Automatically Add Titles is on', async () => {
    const { user, dialog } = await openNew();
    await user.type(within(dialog).getByLabelText('Amount'), '5');
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Bakery Stop');
    await user.click(within(dialog).getByRole('button', { name: 'Dining Out' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    expect(await screen.findByText('Entry saved')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Bakery');
    await user.click(await within(dialog).findByRole('button', { name: 'Bakery Stop' }));
    expect(pressed(dialog, 'Dining Out')).toBe(true);
  });

  it('learns nothing when Automatically Add Titles is off', async () => {
    const off = setAutoAddTitlesStatement(false, utcMillis(1));
    const { user, dialog } = await openNew([...SEED, off]);
    await user.type(within(dialog).getByLabelText('Amount'), '5');
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Bakery Stop');
    await user.click(within(dialog).getByRole('button', { name: 'Dining Out' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    expect(await screen.findByText('Entry saved')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Bakery');
    expect(within(dialog).queryByRole('button', { name: 'Bakery Stop' })).not.toBeInTheDocument();
  });
});
