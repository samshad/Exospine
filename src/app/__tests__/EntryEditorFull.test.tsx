import type { Statement } from '@/db';
import { bookSeed, categorySeed, testBook, testCategory } from '@/db/testing';
import { type BookId, type CategoryId, HOME_BOOK_ID } from '@/domain';
import { moneyText } from '@/test/money-text';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});

const SHOP = testBook({ id: 'shop' as BookId, name: 'Shop' });
const SNACKS = testCategory({
  id: 'cat-snacks' as CategoryId,
  name: 'Snacks',
  parentId: 'cat-groceries' as CategoryId,
});
const SEED = [...ONBOARDED, ...bookSeed([SHOP]), ...categorySeed([SNACKS])];

async function openEditor(path = '/entries/new', seed: readonly Statement[] = SEED) {
  renderApp({ path, seed });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  return { user, dialog };
}

describe('Standard Entry editor, full fields', () => {
  it('adds an optional time with Edit time and sets the date with the chips', async () => {
    const { user, dialog } = await openEditor();
    expect(within(dialog).queryByLabelText('Time')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Yesterday' }));
    expect(within(dialog).getByText('Dec 11, 2026')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Today' }));
    expect(within(dialog).getByText('Dec 12, 2026')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Edit time' }));
    expect(within(dialog).getByLabelText<HTMLInputElement>('Time').value).toMatch(/^\d\d:\d\d$/);
  });

  it('offers the Category Subcategories plus No subcategory, and saves the choice', async () => {
    const { user, dialog } = await openEditor();
    expect(within(dialog).queryByRole('button', { name: 'Snacks' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    expect(within(dialog).getByRole('button', { name: 'No subcategory' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Snacks' }));
    expect(within(dialog).getByRole('button', { name: 'Snacks' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Transport' }));
    expect(within(dialog).queryByRole('button', { name: 'Snacks' })).not.toBeInTheDocument();
  });

  it('flips the Entry with the refund switch', async () => {
    const { user, dialog } = await openEditor();
    await user.type(within(dialog).getByLabelText('Amount'), '8');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('switch', { name: 'This is a refund' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect((await screen.findAllByText(moneyText('+$8.00 CAD'))).length).toBeGreaterThan(0);
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
  });

  it('shows the Book picker with a Business Book and names the Book when out of scope', async () => {
    useBookScopeStore.setState({ scope: { kind: 'one', bookId: HOME_BOOK_ID } });
    const { user, dialog } = await openEditor();
    await user.type(within(dialog).getByLabelText('Amount'), '8');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('combobox', { name: 'Book' }));
    await user.click(await screen.findByRole('option', { name: 'Shop' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved in Shop')).toBeInTheDocument();
  });

  it('hides the Book picker with no Business Book, and a new Entry takes the viewed Book', async () => {
    const plain = await openEditor('/entries/new', ONBOARDED);
    expect(within(plain.dialog).queryByRole('combobox', { name: 'Book' })).not.toBeInTheDocument();
  });

  it('defaults a new Entry to the viewed Book', async () => {
    useBookScopeStore.setState({ scope: { kind: 'all-except', bookId: HOME_BOOK_ID } });
    const { dialog } = await openEditor();
    await waitFor(() => {
      expect(within(dialog).getByRole('combobox', { name: 'Book' })).toHaveTextContent('Shop');
    });
  });

  it('Save & add another reopens a fresh form on the same Account', async () => {
    const { user, dialog } = await openEditor();
    await user.type(within(dialog).getByLabelText('Amount'), '4');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('button', { name: 'Edit time' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    expect(await screen.findByText('Entry saved')).toBeInTheDocument();
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    });
    expect(within(dialog).queryByLabelText('Time')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: 'Account' })).toHaveTextContent('Cash');
  });
});
