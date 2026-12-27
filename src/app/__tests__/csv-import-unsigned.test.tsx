import { createMemoryClient, createMemoryStorage } from '@/db/testing';
import type { MemoryClient } from '@/db/testing';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const CARD_FILE = [
  'Date,Description,Amount,Category',
  '2026-12-01,Grocer,45.00,Food',
  '2026-12-02,Fuel,60.00,Food',
].join('\n');

const ASK = 'Please select Money in or Money out before continuing.';

describe('a card file whose amounts have no sign (#693)', () => {
  it('waits for an answer, and saves "Money out" as spending', async () => {
    let client: MemoryClient | undefined;
    const user = userEvent.setup();
    renderApp({
      path: '/settings/data-backup/import',
      start: memoryStart(ONBOARDED, createMemoryStorage(), async () => {
        client = await createMemoryClient();
        return client;
      }),
    });
    await screen.findByRole('heading', { name: 'Import CSV' });
    await user.upload(
      screen.getByLabelText('Choose CSV file'),
      new File([CARD_FILE], 'card.csv', { type: 'text/csv' }),
    );
    const next = await screen.findByRole('button', { name: 'Continue to Import Check' });
    expect(screen.getByRole('radio', { name: 'Money in' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Money out' })).not.toBeChecked();

    await user.click(next);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(ASK);
    // Just above the buttons, so that a press on a phone shows it.
    expect(alert.nextElementSibling).toContainElement(next);

    await user.click(screen.getByRole('radio', { name: 'Money out' }));
    expect(screen.queryByText(ASK)).not.toBeInTheDocument();
    await user.click(next);
    await user.click(await screen.findByRole('button', { name: 'Confirm Import' }));
    await screen.findByRole('heading', { name: 'Import Complete' });

    if (client === undefined) throw new Error('no database');
    expect(await client.query('SELECT direction FROM entries ORDER BY amount')).toEqual([
      { direction: 'outflow' },
      { direction: 'outflow' },
    ]);
    expect(await client.query("SELECT kind FROM categories WHERE name = 'Food'")).toEqual([
      { kind: 'expense' },
    ]);
  });
});
