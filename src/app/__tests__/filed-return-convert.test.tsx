import { accountStatement, entrySeed, testAccount } from '@/db/testing';
import type { AccountId } from '@/domain';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openFiled } from './helpers/filed-app';
import { startClock } from './helpers/schedule-app';
import { sale, taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const savings = testAccount({ id: 'sav' as AccountId, name: 'Savings', sortOrder: 9 });
const seed = taxSeed(taxFiling('q3'), accountStatement(savings), ...entrySeed([sale('s1')]));

/** The app over this file's seed, with the kinds of the stored Entries. */
function open(path: string) {
  const app = openFiled(path, seed);
  const kinds = () => app.rows<{ kind: string }>('SELECT kind FROM entries');
  const failFilings = () => {
    app.fail('tax_filings');
  };
  return { ...app, kinds, failFilings };
}

/** Switches the open Entry to a Transfer into Savings. */
async function convert(user: ReturnType<typeof userEvent.setup>) {
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Amount');
  await user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
  const converting = await screen.findByRole('dialog', { name: 'Edit entry' });
  await user.click(await within(converting).findByRole('combobox', { name: 'From' }));
  return converting;
}

async function pickOther(user: ReturnType<typeof userEvent.setup>) {
  await user.keyboard('{Escape}');
  const dialog = screen.getByRole('dialog', { name: 'Edit entry' });
  await user.click(within(dialog).getByRole('combobox', { name: 'From' }));
  await user.click(await screen.findByRole('option', { name: /Savings/ }));
  return dialog;
}

describe('Convert of a Covered Entry', () => {
  it('asks on Save even with a new date on the form, shows no banner and "Go back" keeps it', async () => {
    const { user, kinds } = open('/entries/s1');
    await convert(user);
    const dialog = await pickOther(user);
    const date = within(dialog).getByLabelText('Pick a date');
    expect(date).toHaveValue('2026-08-10');
    expect(within(dialog).queryByText(/falls in a filed period/)).not.toBeInTheDocument();
    fireEvent.change(date, { target: { value: '2026-11-05' } });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const asked = await screen.findByRole('dialog', { name: 'Change a filed return?' });
    expect(asked).toHaveTextContent(
      'This entry is dated inside Q3 2026, which you already filed. Saving changes that return.',
    );
    await user.click(within(asked).getByRole('button', { name: 'Go back' }));
    expect(date).toHaveValue('2026-11-05');
    expect(await kinds()).toEqual([{ kind: 'standard' }]);
    expect(screen.queryByText(/^Saved/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await user.click(await screen.findByRole('button', { name: 'Save anyway' }));
    await waitFor(async () => {
      expect(await kinds()).toEqual([{ kind: 'transfer' }, { kind: 'transfer' }]);
    });
    expect(await screen.findByText(/^Saved/)).toBeInTheDocument();
  });

  it('says the Entry could not open, with no convert form, when the filings cannot be read', async () => {
    const { user, kinds, failFilings } = open('/entries/s1');
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Amount');
    failFilings();
    await user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
    const failure = await screen.findByText('Could not open the entry. Try again.');
    const failed = screen.getByRole('dialog', { name: 'Edit entry' });
    expect(failed).toContainElement(failure);
    expect(within(failed).getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(within(failed).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(within(failed).queryByRole('combobox', { name: 'From' })).not.toBeInTheDocument();
    expect(await kinds()).toEqual([{ kind: 'standard' }]);
  });

  it.each(['accounts', 'books'])(
    'a plain Transfer says it could not open when the %s cannot be read',
    async (table) => {
      const { fail } = open('/entries/new?mode=transfer');
      fail(table);
      const dialog = await screen.findByRole('dialog', { name: 'New entry' });
      const failure = 'Could not open the entry. Try again.';
      expect(await within(dialog).findByText(failure)).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument();
      expect(within(dialog).queryByLabelText('Amount')).not.toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    },
  );

  it('keeps the two Book fields of a Transfer at the width of the form', async () => {
    open('/entries/new?mode=transfer');
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    const book = await within(dialog).findByRole('combobox', { name: 'From Book' });
    expect(book.closest('.grid')).toHaveClass('grid-cols-1');
  });

  // Red when line 150 of `use-transfer-editor.ts` waits for every filings query.
  it('a plain Transfer does not wait for the filings and shows no banner', async () => {
    const { user, kinds, failFilings } = open('/entries/new?mode=transfer');
    failFilings();
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    await user.type(await within(dialog).findByLabelText('Amount'), '8');
    fireEvent.change(within(dialog).getByLabelText('Pick a date'), {
      target: { value: '2026-08-10' },
    });
    expect(within(dialog).queryByText(/falls in a filed period/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('combobox', { name: 'To' }));
    await user.click(await screen.findByRole('option', { name: /Savings/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect((await kinds()).filter((row) => row.kind === 'transfer')).toHaveLength(2);
    });
  });
});
