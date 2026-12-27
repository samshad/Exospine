import { createMemoryClient, createMemoryStorage } from '@/db/testing';
import type { MemoryClient } from '@/db/testing';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const FILE = [
  'id,account,amount,currency,date,kind,direction,status,pair_id',
  'a,Cash,-20.00,CAD,2026-12-01,transfer,outflow,posted,tg-1',
  'b,Bank,-20.00,CAD,2026-12-01,transfer,outflow,posted,tg-1',
].join('\n');

it('checks a second import against the saved Transfer half, through the page (#693)', async () => {
  let client: MemoryClient | undefined;
  const user = userEvent.setup();
  renderApp({
    path: '/settings/data-backup/import',
    start: memoryStart(ONBOARDED, createMemoryStorage(), async () => {
      client = await createMemoryClient();
      return client;
    }),
  });
  const pick = async () => {
    await user.upload(
      await screen.findByLabelText('Choose CSV file'),
      new File([FILE], 'exospine.csv', { type: 'text/csv' }),
    );
    await screen.findByRole('heading', { name: 'Import Check' });
  };

  await pick();
  await user.click(screen.getByRole('button', { name: 'Confirm Import' }));
  await user.click(await screen.findByRole('button', { name: 'Import another file' }));
  await pick();

  expect(screen.getByTestId('count-already-present')).toHaveTextContent('1');
  await user.click(screen.getByRole('button', { name: 'Show skipped rows (1)' }));
  expect(
    screen.getByText('Row 3: Transfer halves must be in the same currency and opposite directions'),
  ).toBeInTheDocument();
  expect(await client?.query('SELECT id FROM entries')).toEqual([{ id: 'a' }]);
});
