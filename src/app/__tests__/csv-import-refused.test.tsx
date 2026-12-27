import type { MemoryClient } from '@/db/testing';
import { failReads } from '@/db/testing';
import { screen, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

import {
  account,
  BANK_FILE,
  BROKEN,
  confirmButton as confirm,
  entryIds as ids,
  GONE,
  holdReads,
  openImport as open,
  PAIR_FILE,
  saveFileIds,
  takeGroup,
} from './helpers/refused-import';

/** Deletes an Account behind the screen, as the app marks it. */
const deleteAccount = (client: MemoryClient, id: string) =>
  client.transaction([
    { sql: 'DELETE FROM accounts WHERE id = ?', params: [id] },
    {
      sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
        VALUES (?, 'accounts', ?, 0, 0, 0)`,
      params: [`m-${id}`, id],
    },
  ]);

it('tells of a broken transfer, waits for the new read, then stores each row once', async () => {
  const { user, client, reads } = await open(PAIR_FILE, account('bank', 'Bank'));
  await screen.findByRole('heading', { name: 'Import Check' });
  await takeGroup(client);
  const release = holdReads(reads);

  await user.click(confirm());
  expect(await screen.findByRole('alert')).toHaveTextContent(BROKEN);
  expect(confirm()).toBeDisabled();
  release();
  await waitFor(() => {
    expect(confirm()).toBeEnabled();
  });

  await user.click(confirm());
  await screen.findByRole('button', { name: 'Import another file' });
  expect(await ids(client)).toEqual(['a', 'b', 'c', 'x', 'y'].map((id) => ({ id })));
});

it('keeps Confirm off when the new read leaves nothing to import', async () => {
  const { user, client, reads } = await open(PAIR_FILE, account('bank', 'Bank'));
  await screen.findByRole('heading', { name: 'Import Check' });
  await takeGroup(client);
  const release = holdReads(reads);

  await user.click(confirm());
  await screen.findByRole('alert');
  await saveFileIds(client);
  release();

  await waitFor(() => {
    expect(screen.getByTestId('count-entries-to-save')).toHaveTextContent('0');
  });
  expect(confirm()).toBeDisabled();
});

it('keeps the mapping and choices after a deleted account, and shows the new choice', async () => {
  const { user, client, mapColumns } = await open(
    BANK_FILE,
    account('picked', 'Picked'),
    account('other', 'Other'),
  );
  await mapColumns();
  const choose = async (row: string, name: RegExp) => {
    await user.click(await screen.findByRole('combobox', { name: `Account mapping for ${row}` }));
    await user.click(await screen.findByRole('option', { name }));
  };
  await choose('Checking', /^Picked/);
  await choose('Savings', /^Other/);
  await deleteAccount(client, 'picked');

  await user.click(confirm());
  expect(await screen.findByRole('alert')).toHaveTextContent(GONE);
  const checking = () => screen.getByRole('combobox', { name: 'Account mapping for Checking' });
  await waitFor(() => {
    expect(checking()).toHaveTextContent('Create new Account: Checking');
  });
  expect(screen.getByRole('combobox', { name: 'Account mapping for Savings' })).toHaveTextContent(
    'Other',
  );
  await user.click(confirm());
  await screen.findByRole('button', { name: 'Import another file' });
  expect(
    await client.query(
      `SELECT e.occurred_on AS day, a.name FROM entries e JOIN accounts a ON a.id = e.account_id
       ORDER BY e.occurred_on`,
    ),
  ).toEqual([
    { day: '2026-12-01', name: 'Checking' },
    { day: '2026-12-02', name: 'Other' },
  ]);
});

it('shows a failed new read, and Confirm reads again on the same screen', async () => {
  const { user, client, reads } = await open(PAIR_FILE, account('bank', 'Bank'));
  await screen.findByRole('heading', { name: 'Import Check' });
  await takeGroup(client);
  failReads(reads, 'SELECT id FROM entries');

  await user.click(confirm());
  await waitFor(() => {
    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([
      expect.stringContaining('read failed'),
      BROKEN,
    ]);
  });
  await waitFor(() => {
    expect(confirm()).toBeEnabled();
  });

  await user.click(confirm());
  await waitFor(() => {
    expect(screen.getByRole('alert')).toHaveTextContent(BROKEN);
  });
  await waitFor(() => {
    expect(confirm()).toBeEnabled();
  });
  await user.click(confirm());
  await screen.findByRole('button', { name: 'Import another file' });
  expect(await ids(client)).toHaveLength(5);
});

it('drops the text when the person picks another file', async () => {
  const { user, client, pick } = await open(PAIR_FILE, account('bank', 'Bank'));
  await screen.findByRole('heading', { name: 'Import Check' });
  await takeGroup(client);
  await user.click(confirm());
  await screen.findByRole('alert');

  await user.click(screen.getByRole('button', { name: 'Choose another file' }));
  await pick();
  await screen.findByRole('heading', { name: 'Import Check' });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('does not say "Nothing was imported" of a change that is kept', async () => {
  const { user, client } = await open(PAIR_FILE, account('bank', 'Bank'));
  await screen.findByRole('heading', { name: 'Import Check' });
  client.transaction = () => Promise.reject(new Error('disk full'));

  await user.click(confirm());
  await screen.findAllByText('1 change not saved. Retrying…');
  expect(document.body).not.toHaveTextContent('Nothing was imported');
});
