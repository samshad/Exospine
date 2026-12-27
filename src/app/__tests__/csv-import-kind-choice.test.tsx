import { createMemoryClient, createMemoryStorage, entrySeed, testEntry } from '@/db/testing';
import type { MemoryClient } from '@/db/testing';
import type { EntryId } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const HEAD = 'id,account,amount,currency,date,kind,direction,category name';
const FILE = [
  HEAD,
  'z1,Cash,12.00,CAD,2026-12-01,standard,inflow,Zebra',
  'z2,Cash,3.00,CAD,2026-12-02,standard,inflow,Zebra',
].join('\n');

const csv = (name: string) => new File([FILE], name, { type: 'text/csv' });

async function openCheck() {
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
  await user.upload(screen.getByLabelText('Choose CSV file'), csv('zebra.csv'));
  await screen.findByRole('heading', { name: 'Import Check' });
  if (client === undefined) throw new Error('no database');
  return { user, client };
}

const kindButton = (name: 'expense' | 'income') =>
  within(screen.getByRole('group', { name: 'Category kind for Zebra' })).getByRole('button', {
    name,
  });

/** The person leaves the window and comes back, so the queries read again. */
async function comeBack() {
  await act(async () => {
    window.dispatchEvent(new Event('visibilitychange'));
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
}

async function importAndReadKind(app: Awaited<ReturnType<typeof openCheck>>) {
  await app.user.click(screen.getByRole('button', { name: 'Confirm Import' }));
  await screen.findByRole('heading', { name: 'Import Complete' });
  return app.client.query("SELECT kind FROM categories WHERE name = 'Zebra'");
}

describe('the Kind chosen on Import Check (#693)', () => {
  it('is still shown and saved after the person leaves the window and comes back', async () => {
    const app = await openCheck();
    await app.user.click(kindButton('expense'));

    await comeBack();

    expect(kindButton('expense')).toHaveAttribute('aria-pressed', 'true');
    expect(await importAndReadKind(app)).toEqual([{ kind: 'expense' }]);
  });

  it('is still shown and saved when the data changed meanwhile', async () => {
    const app = await openCheck();
    await app.user.click(kindButton('expense'));
    // Another tab saves an Entry that the file also holds, so a new plan is built.
    await app.client.transaction(entrySeed([testEntry({ id: 'z2' as EntryId, categoryId: null })]));

    await comeBack();

    await waitFor(() => {
      expect(screen.getByTestId('count-already-present')).toHaveTextContent('1');
    });
    expect(kindButton('expense')).toHaveAttribute('aria-pressed', 'true');
    expect(await importAndReadKind(app)).toEqual([{ kind: 'expense' }]);
  });

  it('does not follow into another file', async () => {
    const app = await openCheck();
    await app.user.click(kindButton('expense'));

    await app.user.click(screen.getByRole('button', { name: 'Choose another file' }));
    await app.user.upload(screen.getByLabelText('Choose CSV file'), csv('zebra-2.csv'));
    await screen.findByRole('heading', { name: 'Import Check' });

    expect(kindButton('income')).toHaveAttribute('aria-pressed', 'true');
  });
});
