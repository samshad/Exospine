import type { Account, AccountId, CurrencyCode } from '@/domain';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AccountPicker } from '../AccountPicker';

function account(id: string, name: string, isClosed: boolean): Account {
  return {
    id: id as AccountId,
    name,
    type: 'checking',
    last4: null,
    currency: 'CAD' as CurrencyCode,
    defaultBookId: null,
    colour: null,
    sortOrder: 5,
    isDefault: false,
    isClosed,
  };
}
const OPEN = account('a1', 'Chequing', false);
const CARD = account('a2', 'Old card', true);

async function openList(
  accounts: Parameters<typeof AccountPicker>[0]['accounts'],
  withClosed?: boolean,
) {
  const onChange = vi.fn();
  render(
    <AccountPicker
      accounts={accounts}
      value={null}
      onChange={onChange}
      {...(withClosed === undefined ? {} : { withClosed })}
    />,
  );
  await userEvent.click(screen.getByRole('combobox'));
  return { onChange, list: await screen.findByRole('listbox') };
}

describe('AccountPicker withClosed', () => {
  it('lists open Accounts under "Open Accounts" and closed ones under "Archived / Closed Accounts"', async () => {
    const { list, onChange } = await openList([OPEN, CARD], true);
    const open = within(list).getByRole('group', { name: 'Open Accounts' });
    const closed = within(list).getByRole('group', { name: 'Archived / Closed Accounts' });
    expect(within(open).getByRole('option')).toHaveTextContent('Chequing · CAD');
    expect(within(closed).getByRole('option')).toHaveTextContent('Old card · CAD');
    await userEvent.click(within(closed).getByRole('option'));
    expect(onChange).toHaveBeenCalledWith('a2');
  });

  it('hides the closed group when no Account is closed', async () => {
    const { list } = await openList([OPEN], true);
    expect(within(list).getByText('Open Accounts')).toBeInTheDocument();
    expect(within(list).queryByText('Archived / Closed Accounts')).toBeNull();
  });

  it('keeps today: open Accounts only, no group headings', async () => {
    const { list } = await openList([OPEN, CARD]);
    expect(within(list).getAllByRole('option')).toHaveLength(1);
    expect(within(list).queryByText('Open Accounts')).toBeNull();
    expect(within(list).queryByText('Old card · CAD')).toBeNull();
  });
});
