import type { StartupResult } from '@/db';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const DOT_COMMA = [
  ['customNumberFormat', 'true'],
  ['thousandsSeparator', '.'],
  ['decimalSeparator', ','],
].map((params) => ({
  sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
  params,
}));

async function openEditor(seed = ONBOARDED) {
  const opened: StartupResult[] = [];
  const base = memoryStart(seed);
  const start = async () => {
    const result = await base();
    opened.push(result);
    return result;
  };
  renderApp({ path: '/entries/new', start });
  const user = userEvent.setup();
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  const amount = await within(dialog).findByLabelText('Amount');
  await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
  const save = async (text: string) => {
    await user.clear(amount);
    await user.type(amount, text);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  };
  const amounts = async () => {
    const [first] = opened;
    if (first?.kind !== 'ready') throw new Error('no database');
    return first.database.client.query('SELECT amount FROM entries');
  };
  return { dialog, amount, save, amounts };
}

it('refuses a typed 12,50, alone and in a sum, and then saves 12.50', async () => {
  const { dialog, amount, save, amounts } = await openEditor();
  for (const text of ['12,50', '5+12,50']) {
    await save(text);
    expect(amount).toHaveValue(text);
    expect(amount).toHaveAccessibleDescription(/Enter a number, or a sum like 12\.50\+3\.20/);
    expect(dialog).toBeInTheDocument();
    expect(await amounts()).toEqual([]);
  }
  await save('12.50');
  await waitFor(() => {
    expect(dialog).not.toBeInTheDocument();
  });
  expect(await amounts()).toEqual([{ amount: 1250 }]);
});

it('refuses 12.50 under 1.234,56, with an example in those marks', async () => {
  const { amount, save, amounts } = await openEditor([...ONBOARDED, ...DOT_COMMA]);
  await save('12.50');
  expect(amount).toHaveAccessibleDescription(/Enter a number, or a sum like 12,50\+3,20/);
  expect(await amounts()).toEqual([]);
});
