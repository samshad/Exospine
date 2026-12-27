import type { Statement } from '@/db';
import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId } from '@/domain';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED, renderApp } from './helpers/render-app';

function account(id: string, name: string, sort: number, closed = false): Statement {
  return accountStatement(
    testAccount({ id: id as AccountId, name, sortOrder: sort, isClosed: closed }),
  );
}

const SEED = [
  ...ONBOARDED,
  account('a', 'Alpha', 1),
  account('b', 'Bravo', 2),
  account('c', 'Charlie', 3),
  account('z', 'Zulu', 4, true),
];

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

function must<T>(value: T | null): T {
  if (value === null) throw new Error('element not found');
  return value;
}

function rowNames(): string[] {
  return screen.getAllByRole('listitem').map((row) => within(row).getByRole('heading').textContent);
}

describe('Manage accounts', () => {
  it('opens from the list and shows rows with handle, code and buttons', async () => {
    renderApp({ path: '/accounts', seed: SEED });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: 'Manage & Reorder' }));
    expect(await screen.findByRole('heading', { name: 'Manage accounts' })).toBeInTheDocument();
    expect(rowNames()).toEqual(['Cash', 'Alpha', 'Bravo', 'Charlie', 'Zulu']);
    const row = screen.getByRole('heading', { name: 'Bravo' }).closest('li');
    if (row === null) throw new Error('row not found');
    expect(within(row).getByRole('button', { name: 'Reorder Bravo' })).toBeInTheDocument();
    expect(within(row).getByText('CAD')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add Account' })).toBeInTheDocument();
  });

  it('disables Move up at the top and Move down at the bottom', async () => {
    renderApp({ path: '/accounts/manage', seed: SEED });
    await screen.findByRole('heading', { name: 'Zulu' });
    expect(screen.getAllByRole('button', { name: 'Move up' })[0]).toBeDisabled();
    expect(screen.getAllByRole('button', { name: 'Move down' }).at(-1)).toBeDisabled();
  });

  it('moves rows with the keyboard and Done saves the new order on the list', async () => {
    renderApp({ path: '/accounts/manage', seed: SEED });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Zulu' });
    const up = screen.getAllByRole('button', { name: 'Move up' })[3];
    if (up === undefined) throw new Error('no button');
    up.focus();
    await user.keyboard('{Enter}');
    expect(rowNames()).toEqual(['Cash', 'Alpha', 'Charlie', 'Bravo', 'Zulu']);
    const down = screen.getAllByRole('button', { name: 'Move down' })[1];
    if (down === undefined) throw new Error('no button');
    down.focus();
    await user.keyboard(' ');
    expect(rowNames()).toEqual(['Cash', 'Charlie', 'Alpha', 'Bravo', 'Zulu']);

    await user.click(screen.getByRole('button', { name: 'Done' }));
    await screen.findByRole('heading', { name: 'Accounts' });
    const rows = await screen.findAllByRole('heading', { level: 3 });
    expect(rows.map((h) => h.textContent)).toEqual(['Cash', 'Charlie', 'Alpha', 'Bravo', 'Zulu']);
  });

  it('moves a row by dragging its handle onto another row', async () => {
    renderApp({ path: '/accounts/manage', seed: SEED });
    await screen.findByRole('heading', { name: 'Zulu' });
    const handle = screen.getByRole('button', { name: 'Reorder Charlie' });
    const target = screen.getByRole('heading', { name: 'Alpha' }).closest('li');
    if (target === null) throw new Error('row not found');
    fireEvent.dragStart(handle, { dataTransfer: { setData: vi.fn(), effectAllowed: '' } });
    fireEvent.dragOver(target);
    fireEvent.drop(target);
    expect(rowNames()).toEqual(['Cash', 'Charlie', 'Alpha', 'Bravo', 'Zulu']);
  });

  it('goes back to the list without saving when nothing changed', async () => {
    renderApp({ path: '/accounts/manage', seed: SEED });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Zulu' });
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByRole('heading', { name: 'Accounts' })).toBeInTheDocument();
  });

  it('asks before leaving with an unsaved order, and keeps it on Keep Editing', async () => {
    renderApp({ path: '/accounts/manage', seed: SEED });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Zulu' });
    await user.click(screen.getByRole('button', { name: 'Reorder Charlie' }));
    await user.keyboard('{ArrowUp}');
    expect(rowNames()).toEqual(['Cash', 'Alpha', 'Charlie', 'Bravo', 'Zulu']);

    const addAccount = screen.getByRole('link', { name: 'Add Account' });
    await user.click(addAccount);
    const prompt = await screen.findByRole('dialog', { name: 'Discard changes?' });
    expect(within(prompt).getByText(/new account order isn't saved/)).toBeInTheDocument();
    await user.click(within(prompt).getByRole('button', { name: 'Keep Editing' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(rowNames()).toEqual(['Cash', 'Alpha', 'Charlie', 'Bravo', 'Zulu']);

    await user.click(addAccount);
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    expect(await screen.findByRole('dialog', { name: 'Add account' })).toBeInTheDocument();
  });

  it("opens a row's editor without asking, keeps the moved order behind it and after, and Done saves it", async () => {
    renderApp({ path: '/accounts/manage', seed: SEED });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Zulu' });
    await user.click(screen.getByRole('button', { name: 'Reorder Charlie' }));
    await user.keyboard('{ArrowUp}');
    await user.click(
      within(must(screen.getByRole('heading', { name: 'Alpha' }).closest('li'))).getByRole('link', {
        name: 'Edit',
      }),
    );

    const editor = await screen.findByRole('dialog', { name: 'Edit account' });
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).not.toBeInTheDocument();
    await user.click(within(editor).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit account' })).not.toBeInTheDocument();
    });
    expect(rowNames()).toEqual(['Cash', 'Alpha', 'Charlie', 'Bravo', 'Zulu']);

    await user.click(screen.getByRole('button', { name: 'Done' }));
    await screen.findByRole('heading', { name: 'Accounts' });
    const rows = await screen.findAllByRole('heading', { level: 3 });
    expect(rows.map((h) => h.textContent)).toEqual(['Cash', 'Alpha', 'Charlie', 'Bravo', 'Zulu']);
  });

  it('drops the moved order after Discard, so Back shows the saved order', async () => {
    renderApp({ path: '/accounts', seed: SEED });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: 'Manage & Reorder' }));
    await screen.findByRole('heading', { name: 'Zulu' });
    await user.click(screen.getByRole('button', { name: 'Reorder Charlie' }));
    await user.keyboard('{ArrowUp}');
    await user.click(screen.getByRole('link', { name: 'Add Account' }));
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await screen.findByRole('dialog', { name: 'Add account' });

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await screen.findByRole('heading', { name: 'Zulu' });
    expect(rowNames()).toEqual(['Cash', 'Alpha', 'Bravo', 'Charlie', 'Zulu']);
  });
});
