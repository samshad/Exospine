import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ACCOUNT_GONE, deleteAccountElsewhere } from './helpers/deleted-account';
import {
  closed,
  editor,
  fillEntry,
  openSchedule,
  startClock,
  type User,
} from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const account = (id: string, name: string) =>
  accountStatement(testAccount({ id: id as AccountId, name }));
const ACCOUNTS = [account('chq', 'Chequing'), account('sav', 'Savings')];

async function pick(user: User, name: string, option: RegExp) {
  await user.click(screen.getByRole('combobox', { name }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('A Save that was refused because its Account is gone', () => {
  it('keeps the Entry open with what was typed and the reason; another Account saves it once', async () => {
    const app = openSchedule('/entries/new', ACCOUNTS);
    const { user, rows } = app;
    const dialog = await editor('New entry');
    await fillEntry(user, dialog, '12.50');
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Market');
    await pick(user, 'Account', /Chequing/);
    await deleteAccountElsewhere(app, 'chq');

    const save = within(dialog).getByRole('button', { name: 'Save' });
    await user.click(save);
    expect(await within(dialog).findByText(ACCOUNT_GONE)).toHaveAttribute('role', 'alert');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('12.50');
    expect(within(dialog).getByLabelText('Title (optional)')).toHaveValue('Market');
    expect(within(dialog).getByRole('button', { name: 'Groceries' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(await rows()).toEqual([]);

    await pick(user, 'Account', /Savings/);
    await user.click(save);
    await closed('New entry');
    expect(screen.queryByText(ACCOUNT_GONE)).toBeNull();
    expect(await rows()).toMatchObject([{ title: 'Market', amount: 1250 }]);
  });

  it('keeps the Transfer open with what was typed and the reason; another Account saves it once', async () => {
    const app = openSchedule('/entries/new?mode=transfer&from=default', ACCOUNTS);
    const { user, rows } = app;
    const dialog = await editor('New entry');
    await user.type(within(dialog).getByLabelText('Amount'), '25');
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Float');
    await pick(user, 'To', /Chequing/);
    await deleteAccountElsewhere(app, 'chq');

    const save = within(dialog).getByRole('button', { name: 'Save' });
    await user.click(save);
    expect(await within(dialog).findByText(ACCOUNT_GONE)).toHaveAttribute('role', 'alert');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('25');
    expect(within(dialog).getByLabelText('Title (optional)')).toHaveValue('Float');
    expect(screen.getByRole('combobox', { name: 'From' })).toHaveTextContent('Cash');
    expect(await rows()).toEqual([]);

    await pick(user, 'To', /Savings/);
    await user.click(save);
    await closed('New entry');
    expect(screen.queryByText(ACCOUNT_GONE)).toBeNull();
    expect((await rows()).map((row) => [row.title, row.amount, row.direction]).sort()).toEqual([
      ['Float', 2500, 'inflow'],
      ['Float', 2500, 'outflow'],
    ]);
  });
});
