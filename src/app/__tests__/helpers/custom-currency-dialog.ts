import { screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { custom } from './custom-currency';
import { openKeptApp } from './kept-app';

export const LOCKED = 'Code and decimal places are locked while this currency is in use.';

export const USED_BY_ACCOUNT = {
  sql: `INSERT INTO accounts (id, name, currency, created_at, updated_at)
    VALUES ('a9', 'Vault', 'PTS', 10, 10)`,
};

/** The edit dialog of PTS (0 decimals, unused), with `decimals` typed. */
export async function editing(decimals: string) {
  const app = await openKeptApp('/settings/formatting', [custom('pts', 'PTS', 0)]);
  await app.user.click(await screen.findByRole('button', { name: 'Edit PTS' }));
  const dialog = await screen.findByRole('dialog', { name: 'Edit custom currency' });
  const field = within(dialog).getByLabelText('Decimal places');
  await waitFor(() => {
    expect(field).toBeEnabled();
  });
  await app.user.clear(field);
  await app.user.type(field, decimals);
  const save = () => app.user.click(within(dialog).getByRole('button', { name: 'Save' }));
  const stored = async () =>
    (await app.query<{ exponent: number }>('SELECT exponent FROM custom_currencies'))[0]?.exponent;
  return { ...app, save, stored };
}

/** What the person reads: is the dialog open, its decimals, the locked line, and "Saved". */
export function shown() {
  const dialog = screen.queryByRole('dialog', { name: 'Edit custom currency' });
  const decimals = dialog && within(dialog).getByLabelText<HTMLInputElement>('Decimal places');
  return {
    open: dialog !== null,
    decimals: decimals?.value ?? null,
    locked: screen.queryByText(LOCKED) !== null,
    saved: screen.queryByText('Saved') !== null,
  };
}

/** The edit was held back: the stored decimals, the reason, and no "Saved". */
export const REFUSED = { open: true, decimals: '0', locked: true, saved: false };
