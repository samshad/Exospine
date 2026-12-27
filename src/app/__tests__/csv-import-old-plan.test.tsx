import { failReads } from '@/db/testing';
import { screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import {
  account,
  BANK_FILE,
  BROKEN,
  confirmButton,
  entryIds,
  holdReads,
  openImport,
  PAIR_FILE,
  saveFileIds,
  takeGroup,
} from './helpers/refused-import';

// After a refused import the plan on the screen is old: it must never be sent again.

it('has no moment with Confirm on between the refusal and the new plan', async () => {
  const { user, client, reads } = await openImport(PAIR_FILE, account('bank', 'Bank'));
  await screen.findByRole('heading', { name: 'Import Check' });
  await takeGroup(client);
  const release = holdReads(reads);
  let redraws = 0;
  let drawnOn = 0;
  // Looks at every redraw since the refusal is told, not only at the ones a test waits for.
  const observer = new MutationObserver(() => {
    if (screen.queryByRole('alert') === null) return;
    redraws += 1;
    if (!confirmButton().hasAttribute('disabled')) drawnOn += 1;
  });
  observer.observe(document.body, { subtree: true, childList: true, attributes: true });

  await user.click(confirmButton());
  await screen.findByRole('alert');
  await saveFileIds(client);
  release();
  await waitFor(() => {
    expect(screen.getByTestId('count-entries-to-save')).toHaveTextContent('0');
  });
  await waitFor(() => {
    expect(confirmButton()).toBeDisabled();
  });
  observer.disconnect();
  expect(redraws).toBeGreaterThan(0);
  expect(drawnOn).toBe(0);
});

it('reads every saved list of the plan anew', async () => {
  const { user, client, reads } = await openImport(PAIR_FILE, account('bank', 'Bank'));
  await screen.findByRole('heading', { name: 'Import Check' });
  await takeGroup(client);
  const query = vi.spyOn(reads, 'query');

  await user.click(confirmButton());
  await screen.findByRole('alert');
  await waitFor(() => {
    expect(confirmButton()).toBeEnabled();
  });
  const sent = query.mock.calls.map(([sql]) => sql).join('\n');
  const lists = ['books', 'accounts', 'categories', 'entries', 'budgets', 'goals'];
  for (const table of [...lists, 'synced_settings', 'custom_currencies']) {
    expect(sent).toMatch(new RegExp(`FROM ${table}\\b`));
  }
});

it('sends nothing after a failed new read until a read has worked', async () => {
  const { user, client, reads } = await openImport(PAIR_FILE, account('bank', 'Bank'));
  await screen.findByRole('heading', { name: 'Import Check' });
  await takeGroup(client);
  failReads(reads, 'SELECT id FROM entries');
  await user.click(confirmButton());
  await waitFor(() => {
    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([
      expect.stringContaining('read failed'),
      BROKEN,
    ]);
  });
  await waitFor(() => {
    expect(confirmButton()).toBeEnabled();
  });

  const send = vi.spyOn(client, 'transaction');
  await user.click(confirmButton());
  await waitFor(() => {
    expect(screen.getByRole('alert')).toHaveTextContent(BROKEN);
  });
  await waitFor(() => {
    expect(confirmButton()).toBeEnabled();
  });
  expect(send).not.toHaveBeenCalled();
  await user.click(confirmButton());
  await screen.findByRole('button', { name: 'Import another file' });
  expect(await entryIds(client)).toHaveLength(5);
});

it('keeps Confirm off for another file while the first is still being saved', async () => {
  const { user, client, pick, mapColumns } = await openImport(BANK_FILE);
  await mapColumns();
  await screen.findByRole('heading', { name: 'Import Check' });
  const send = client.transaction.bind(client);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  client.transaction = async (...args) => {
    await held;
    return send(...args);
  };
  await user.click(confirmButton());
  await screen.findByRole('button', { name: 'Importing…' });

  await user.click(screen.getByRole('button', { name: 'Choose another file' }));
  await pick();
  await mapColumns();
  await screen.findByRole('heading', { name: 'Import Check' });
  const second = screen.getByRole('button', { name: /^(Importing…|Confirm Import)$/ });
  await user.click(second);
  release();
  await screen.findByRole('button', { name: 'Import another file' });
  await waitFor(async () => {
    expect(await entryIds(client)).toHaveLength(2);
  });
});
