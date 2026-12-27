/** Archive and Restore of a Loan pressed twice, still open, or around a deleted payment (#663). */
import type { Statement } from '@/db';
import { pressAt } from '@/test/press-at';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { archived, COUNT, FLEXIBLE, openArchived } from './helpers/archived-loan-edit';
import { installmentLoanSeed } from './helpers/installment-seed';
import { loanSet, UNCHECKED } from './helpers/loan-edit-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const ASKS = {
  Archive: ['Archive loan?', 'Archive loan'],
  Restore: ['Turn the plan back on?', 'Turn plan back on'],
} as const;
/** Two places: a press where a dialog just closed does nothing for a short while. */
const PLACES = { Archive: [100, 100], Restore: [300, 300] } as const;
const sum = (amounts: readonly number[]) => amounts.reduce((all, one) => all + one, 0);

async function open(seed: readonly Statement[]) {
  const app = await openArchived(seed);
  /** The button that archives or restores, in its open dialog. */
  const ask = async (name: keyof typeof ASKS) => {
    const [dialog, answer] = ASKS[name];
    await app.go('/plan/loans/l1');
    await app.user.click(await screen.findByRole('button', { name }));
    await app.settle();
    return within(await screen.findByRole('dialog', { name: dialog })).getByRole('button', {
      name: answer,
    });
  };
  return {
    ...app,
    ask,
    archive: async () => {
      await app.user.click(await ask('Archive'));
      await app.settle();
    },
    /** The second press comes while the first write is still on its way. */
    twice: async (name: keyof typeof ASKS) => {
      const button = await ask(name);
      const [x, y] = PLACES[name];
      const land = app.hold();
      await act(async () => {
        pressAt(button, x, y);
        for (let turn = 0; turn < 3; turn += 1) await Promise.resolve();
        pressAt(button, x, y);
      });
      await app.settle();
      land();
      await app.settle();
    },
  };
}

describe('Archive and Restore of a Loan', () => {
  it('pressed twice quickly, each: stored once, one set of Installments, one toast each', async () => {
    const app = await open(installmentLoanSeed());
    await app.twice('Archive');
    expect(await app.stored()).toMatchObject({ waits: [], archived: 1, remembered: 4 });
    expect(app.said()).toEqual(['Archived "Car loan"']);
    await app.twice('Restore');
    expect(await app.stored()).toMatchObject({
      waits: [25000, 25000, 25000, 25000],
      archived: 0,
      remembered: null,
    });
    expect(app.said()).toEqual(['Archived "Car loan"', 'Unarchived "Car loan"']);
    expect(app.unsaved()).toBe(0);
  });

  it('while the press is open and nothing proves that it landed: told as unchecked', async () => {
    const app = await open([
      ...archived(null, FLEXIBLE),
      { sql: "UPDATE loans SET is_archived = 0, is_pinned = 1 WHERE id = 'l1'" },
    ]);
    app.changeBefore(loanSet('sort_order = 5'));
    await app.archive();
    expect(await app.stored()).toMatchObject({ waits: [], archived: 0 });
    expect(app.said()).toEqual([UNCHECKED('Car loan')]);
    // Nothing was kept, so the press itself told it.
    expect(app.unsaved()).toBe(0);
  });

  it('a payment deleted while archived cannot come back yet, and Restore spreads what is left', async () => {
    const app = await open(installmentLoanSeed());
    await app.type(COUNT, '5');
    await app.save();
    await app.go('/entries/scheduled');
    const [payNow] = await screen.findAllByRole('button', { name: 'Pay now' });
    if (payNow === undefined) throw new Error('Nothing to pay.');
    await app.user.click(payNow);
    await app.settle();
    const payments = () =>
      app.query<{ title: string; amount: number }>(
        `SELECT title, amount FROM entries
          WHERE loan_id = 'l1' AND kind = 'loan-payment' AND status <> 'scheduled'`,
      );
    const [payment] = await payments();
    if (payment === undefined) throw new Error('Nothing was paid.');
    expect(payment.amount).toBe(20000);
    expect(await app.waiting()).toHaveLength(4);

    await app.archive();
    expect(await app.stored()).toMatchObject({ waits: [], archived: 1, remembered: 4, total: 5 });

    await app.go('/entries');
    await app.user.click(await screen.findByRole('checkbox', { name: `Select ${payment.title}` }));
    await app.user.click(await screen.findByRole('button', { name: 'Delete' }));
    await app.settle();
    expect(await payments()).toEqual([]);
    expect(await app.stored()).toMatchObject({ waits: [], archived: 1, remembered: 4, total: 5 });

    await app.go('/settings/recently-deleted');
    const row = await screen.findByRole('listitem', { name: payment.title });
    await app.user.click(within(row).getByRole('button', { name: 'Restore' }));
    await app.settle();
    // An archived Loan takes no payment back: the app tells to restore the Loan first.
    const refused = within(await screen.findByRole('dialog', { name: 'Cannot restore entry' }));
    expect(refused.getByText(/^This loan is archived\. Restore the loan first/)).toBeVisible();
    await app.user.click(refused.getByRole('button', { name: 'OK' }));
    expect(await payments()).toEqual([]);

    expect(await app.restore()).toBe(true);
    expect(await app.stored()).toMatchObject({ archived: 0, remembered: null });
    expect(sum(await app.waiting())).toBe(100000);
  });
});
