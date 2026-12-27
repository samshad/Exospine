import { entrySeed, testEntry } from '@/db/testing';
import type { StartupResult } from '@/db';
import type { EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

type Row = Record<string, string | number | null>;

it('brings a deleted Entry back with Ctrl+Z', async () => {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([
    ...ONBOARDED,
    ...entrySeed([testEntry({ id: 'e1' as EntryId, title: 'Lunch' })]),
  ]);
  renderApp({
    path: '/entries/e1',
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const user = userEvent.setup();
  const query = (sql: string) => opened[0]?.client.query<Row>(sql) ?? Promise.resolve([]);
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Amount');

  await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
  await screen.findByText('Entry deleted');
  expect(await query('SELECT id FROM entries')).toEqual([]);
  await user.keyboard('{Control>}z{/Control}');

  await waitFor(async () => {
    expect(await query('SELECT id FROM entries')).toEqual([{ id: 'e1' }]);
  });
  expect(await query('SELECT item_type FROM recently_deleted')).toEqual([]);
  await waitFor(() => {
    expect(screen.queryByText('Entry deleted')).not.toBeInTheDocument();
  });
});
