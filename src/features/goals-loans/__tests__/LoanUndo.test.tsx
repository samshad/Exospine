import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ForgiveHost } from './loan-action-hosts';
import { renderLoanAction } from './render-loan-action';
import { LOAN, loanSeed, waitingRow } from './loan-action-seed';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const WAITING = [waitingRow('w1', '2026-12-20'), waitingRow('w2', '2027-01-20')];

/** Forgives the whole Loan and lands on the toast's Undo button. */
async function forgiven() {
  const app = await renderLoanAction(<ForgiveHost loanId={LOAN} />, loanSeed({}, WAITING));
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'Forgive remaining' });
  await user.click(await within(dialog).findByRole('button', { name: 'Forgive remaining' }));
  const undo = await screen.findByRole('button', { name: 'Undo' });
  const count = async (where: string) =>
    (await app.query<{ n: number }>(`SELECT COUNT(*) AS n FROM entries WHERE ${where}`))[0]?.n;
  return { app, user, undo, count };
}

describe('Undo of a Loan action from its toast', () => {
  it('takes the forgiveness back: the row goes, the waiting rows return, the Loan reopens', async () => {
    const { user, undo, count } = await forgiven();
    expect(await screen.findByText('Loan settled')).toBeVisible();
    await user.click(undo);
    expect(await screen.findByText('Loan open')).toBeVisible();
    expect(await count("kind = 'loan-forgiveness'")).toBe(0);
    expect(await count("status = 'scheduled'")).toBe(2);
  });

  it('says so when it was already undone', async () => {
    const { app, user, undo, count } = await forgiven();
    await app.write([{ sql: "DELETE FROM entries WHERE kind = 'loan-forgiveness'", params: [] }]);
    await user.click(undo);
    expect(await screen.findByText("Couldn't undo. It was already undone.")).toBeVisible();
    expect(await count("status = 'scheduled'")).toBe(0);
  });

  it('says so when a row changed since, and leaves everything as it is', async () => {
    const { app, user, undo, count } = await forgiven();
    await app.write([
      {
        sql: "UPDATE entries SET updated_at = updated_at + 1000 WHERE kind = 'loan-forgiveness'",
        params: [],
      },
    ]);
    await user.click(undo);
    expect(await screen.findByText("Couldn't undo. A row changed since.")).toBeVisible();
    await waitFor(async () => {
      expect(await count("kind = 'loan-forgiveness'")).toBe(1);
    });
    expect(await count("status = 'scheduled'")).toBe(0);
  });
});
