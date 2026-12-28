import { saveKeys, type StartupResult, type Statement } from '@/db';
import { loanStatement, testLoan } from '@/db/testing/loan-fixture';
import { type LoanId } from '@/domain';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const GENERAL = 'Something is wrong with this entry. Check it and try again.';

async function open(extra: readonly Statement[] = []) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([
    ...ONBOARDED,
    loanStatement(
      testLoan({
        id: 'l-car' as LoanId,
        name: 'Car loan',
        direction: 'borrowed',
        countedCategoryId: 'cat-transport' as never,
      }),
    ),
    ...extra,
  ]);
  renderApp({
    path: '/entries/new',
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  await user.type(within(dialog).getByLabelText('Amount'), '10');
  await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
  const pick = async (name: string) => {
    await user.click(await within(dialog).findByRole('combobox', { name: 'Loan' }));
    await user.click(await screen.findByRole('option', { name }));
  };
  return { user, dialog, pick, opened };
}

describe('Loan link on an unsaved Entry', () => {
  it('hides the Schedule control once a Loan is linked and shows it again when unlinked', async () => {
    const { dialog, pick } = await open();
    expect(within(dialog).getByText('Schedule')).toBeVisible();
    await pick('Car loan');
    expect(within(dialog).queryByText('Schedule')).toBeNull();
    await pick('No loan');
    expect(within(dialog).getByText('Schedule')).toBeVisible();
  });

  it('gives a No-account Loan no interest field, and links as today (story 3)', async () => {
    const { user, dialog, pick, opened } = await open();
    await pick('Car loan');
    expect(within(dialog).queryByLabelText('Interest or fees in this payment')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(
        await opened[0]?.client.query(
          'SELECT kind, amount, loan_interest_amount AS interest, category_id AS category FROM entries',
        ),
      ).toEqual([
        { kind: 'loan-payment', amount: 1000, interest: null, category: 'cat-transport' },
      ]);
    });
  });

  it('asks for a Category again after the link is removed (story 97)', async () => {
    const { user, dialog, pick } = await open();
    await pick('Car loan');
    await pick('No loan');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Choose a category')).toBeVisible();
  });

  it('shows the mapped message and stays open when the Loan refuses the write', async () => {
    const { user, dialog, pick, opened } = await open();
    await pick('Car loan');
    // The Loan goes away after the picker loaded it: the write is refused whole.
    await opened[0]?.tracker.write(saveKeys.preference('gone'), [
      { sql: "DELETE FROM loans WHERE id = 'l-car'", params: [] },
    ]);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText(GENERAL)).toBeVisible();
    expect(screen.getByRole('dialog', { name: 'New entry' })).toBeVisible();
    await waitFor(async () => {
      expect(await opened[0]?.client.query('SELECT id FROM entries')).toEqual([]);
    });
  });

  it('refuses a paid date after today before Save writes anything (02 §4.8.7)', async () => {
    const { user, dialog, pick, opened } = await open();
    await pick('Car loan');
    fireEvent.change(within(dialog).getByLabelText('Pick a date'), {
      target: { value: '2026-12-20' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText("The paid date can't be in the future.")).toBeVisible();
    // The Loan section's own check, before Save: the message sits on the picker.
    expect(within(dialog).getByRole('combobox', { name: 'Loan' })).toHaveAccessibleDescription(
      "The paid date can't be in the future.",
    );
    expect(await opened[0]?.client.query('SELECT id FROM entries')).toEqual([]);
  });

  it('shows no refusal text while a plain save is retrying', async () => {
    const { user, dialog } = await open([
      {
        sql: `CREATE TRIGGER refuse_entry BEFORE INSERT ON entries
          BEGIN SELECT RAISE(ABORT, 'disk full'); END`,
        params: [],
      },
    ]);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(within(dialog).queryByText(GENERAL)).toBeNull();
  });
});
