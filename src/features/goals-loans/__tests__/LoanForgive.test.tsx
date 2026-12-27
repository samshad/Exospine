import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ForgiveHost } from './loan-action-hosts';
import { renderLoanAction } from './render-loan-action';
import { LOAN, loanSeed, paymentRow, waitingRow } from './loan-action-seed';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const BODY =
  'Records one no-account entry for what is left and settles this loan with no account balance change.';
const WAITING = [waitingRow('w1', '2026-12-20'), waitingRow('w2', '2027-01-20')];

async function open(
  loan: Parameters<typeof loanSeed>[0],
  rows: Parameters<typeof loanSeed>[1] = WAITING,
  extra: Parameters<typeof loanSeed>[2] = [],
) {
  const app = await renderLoanAction(<ForgiveHost loanId={LOAN} />, loanSeed(loan, rows, extra));
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'Forgive remaining' });
  await within(dialog).findByText(/Car loan/);
  const forgiven = () =>
    app.query<{
      amount: number;
      category_id: string | null;
      account_id: string | null;
      occurred_on: string;
    }>(
      "SELECT amount, category_id, account_id, occurred_on FROM entries WHERE kind = 'loan-forgiveness'",
    );
  return { app, user, dialog, forgiven };
}
const submit = (dialog: HTMLElement) =>
  within(dialog).getByRole('button', { name: 'Forgive remaining' });

describe('Forgive remaining', () => {
  it('names the loan and says what a Borrowed loan forgives, beside the body line', async () => {
    const { dialog } = await open({ direction: 'borrowed' });
    expect(await within(dialog).findByText(BODY)).toBeVisible();
    expect(within(dialog).getByText(/^They let you off .*1,000\.00/)).toBeVisible();
    expect(within(dialog).getByText(BODY)).toBeVisible();
    expect(within(dialog).getByRole('radio', { name: "Don't count it" })).toBeChecked();
    expect(within(dialog).getByRole('radio', { name: 'Count as income' })).toBeVisible();
    expect(submit(dialog)).toBeEnabled();
  });

  it('says what a Lent loan forgives and counts it as an expense', async () => {
    const { dialog } = await open({ direction: 'lent' });
    expect(await within(dialog).findByText(/^You let them off .*1,000\.00/)).toBeVisible();
    expect(within(dialog).getByRole('radio', { name: 'Count as expense' })).toBeVisible();
    expect(within(dialog).queryByRole('radio', { name: 'Count as income' })).toBeNull();
  });

  it('shows a Category picker only when counting, and needs a pick', async () => {
    const { user, dialog } = await open({ direction: 'borrowed' });
    await within(dialog).findByText(BODY);
    expect(within(dialog).queryByRole('button', { name: 'Salary' })).toBeNull();
    await user.click(within(dialog).getByRole('radio', { name: 'Count as income' }));
    expect(submit(dialog)).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Salary' }));
    expect(submit(dialog)).toBeEnabled();
    await user.click(within(dialog).getByRole('radio', { name: "Don't count it" }));
    expect(within(dialog).queryByRole('button', { name: 'Salary' })).toBeNull();
    expect(submit(dialog)).toBeEnabled();
  });

  it('writes one no-account forgiveness row, settles the loan and removes the waiting rows', async () => {
    const { app, user, dialog, forgiven } = await open({ direction: 'lent' });
    await user.click(await within(dialog).findByRole('button', { name: 'Forgive remaining' }));
    await waitFor(async () => {
      expect(await forgiven()).toEqual([
        { amount: 100000, category_id: null, account_id: null, occurred_on: '2026-12-12' },
      ]);
    });
    expect(await screen.findByText('Loan settled')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.query("SELECT id FROM entries WHERE status = 'scheduled'")).toEqual([]);
    expect(await screen.findByText(/^Forgave .*1,000\.00/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeVisible();
  });

  it('stays open and quiet while the Save Tracker retries the forgiveness', async () => {
    const { app, user, dialog, forgiven } = await open({ direction: 'lent' });
    await within(dialog).findByText(BODY);
    const broken = await app.write([
      {
        sql: "CREATE TRIGGER no_entries BEFORE INSERT ON entries BEGIN SELECT RAISE(ABORT, 'broken'); END",
        params: [],
      },
    ]);
    expect(broken.saved).toBe(true);
    await user.click(submit(dialog));
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeEnabled();
    });
    expect(submit(dialog)).toBeDisabled();
    expect(screen.getByRole('dialog', { name: 'Forgive remaining' })).toBeVisible();
    expect(screen.queryByText("Couldn't record it. Nothing was changed.")).toBeNull();
    expect(screen.queryByText(/^Forgave /)).toBeNull();
    expect(await forgiven()).toEqual([]);
  });

  it('writes the counted Category when counting', async () => {
    const { user, dialog, forgiven } = await open({ direction: 'borrowed' });
    await user.click(await within(dialog).findByRole('radio', { name: 'Count as income' }));
    await user.click(within(dialog).getByRole('button', { name: 'Salary' }));
    await user.click(submit(dialog));
    await waitFor(async () => {
      expect(await forgiven()).toHaveLength(1);
    });
    expect((await forgiven())[0]?.category_id).not.toBeNull();
  });

  it('asks for a Category first when none of that kind exists', async () => {
    const { user, dialog } = await open({ direction: 'borrowed' }, WAITING, [
      { sql: "DELETE FROM categories WHERE kind = 'income'", params: [] },
    ]);
    await user.click(await within(dialog).findByRole('radio', { name: 'Count as income' }));
    expect(await within(dialog).findByText('Add an Income category first')).toBeVisible();
    expect(submit(dialog)).toBeDisabled();
  });

  it('says a settled loan is already settled and offers no Forgive', async () => {
    const { dialog } = await open({ direction: 'lent' }, [paymentRow('p1', 100000)]);
    expect(await within(dialog).findByText('This loan is already settled.')).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: 'Forgive remaining' })).toBeNull();
  });

  it('shows the title with a Cancel and a disabled submit while the loan loads', async () => {
    await renderLoanAction(
      <ForgiveHost loanId={LOAN} />,
      loanSeed({ direction: 'lent' }, WAITING, []),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Forgive remaining' });
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeVisible();
    expect(submit(dialog)).toBeDisabled();
    expect(await within(dialog).findByText(/Car loan/)).toBeVisible();
    expect(submit(dialog)).toBeEnabled();
  });
});
