import { HOME_BOOK_ID } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installmentLoanSeed, makeUneven } from './helpers/installment-seed';
import { expectKept, KEPT_LINE, openKeptApp } from './helpers/kept-app';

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

const FORGIVE = 'Forgive remaining';
const PAGE = '/plan/loans/l1';
const FOUR = [25000, 25000, 25000, 25000];

/** The page of a Loan of 1,000.00 in four waiting Installments, uneven: a Respread makes them `FOUR`. */
async function openLoan(more: ReturnType<typeof installmentLoanSeed> = []) {
  const app = await openKeptApp(PAGE, [...installmentLoanSeed(), makeUneven(), ...more]);
  const amounts = async (where: string) =>
    (
      await app.query<{ amount: number }>(
        `SELECT amount FROM entries WHERE loan_id = 'l1' AND ${where}`,
      )
    ).map((row) => row.amount);
  await screen.findByRole('button', { name: 'Respread' });
  await app.settle();
  return {
    ...app,
    forgiven: () => amounts("kind = 'loan-forgiveness'"),
    waiting: () => amounts("status = 'scheduled'"),
    openForgive: async () => {
      await app.user.click(await screen.findByRole('button', { name: FORGIVE }));
      await within(await screen.findByRole('dialog', { name: FORGIVE })).findByText(/1,000\.00/);
    },
    pressForgive: async () => {
      const dialog = within(screen.getByRole('dialog', { name: FORGIVE }));
      await app.user.click(dialog.getByRole('button', { name: FORGIVE }));
      await app.settle();
    },
    pressRespread: async () => {
      await app.user.click(await screen.findByRole('button', { name: 'Respread' }));
      await app.settle();
    },
    cancel: async () => {
      await app.user.click(screen.getByRole('button', { name: 'Cancel' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
    },
    /** Leaves the Loan page and comes back to it. */
    leaveAndReturn: async () => {
      await app.go('/plan/loans');
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: 'Respread' })).toBeNull();
      });
      await app.go(PAGE);
      expect(await screen.findByRole('button', { name: 'Respread' })).toBeEnabled();
    },
  };
}

describe('Forgive whose write is kept', () => {
  it('pressed twice forgives once, and closes when it is saved', async () => {
    const app = await openLoan();
    await app.openForgive();
    app.refuse();
    await app.pressForgive();
    await expectKept(FORGIVE, FORGIVE);
    await app.pressForgive();
    await app.mend();
    expect(await app.forgiven()).toEqual([100000]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.waiting()).toEqual([]);
  });

  it('closed, opened and pressed again forgives once', async () => {
    const app = await openLoan();
    await app.openForgive();
    app.refuse();
    await app.pressForgive();
    await app.cancel();
    await app.openForgive();
    await app.pressForgive();
    expect(app.unsaved()).toBe(1);
    await app.mend();
    expect(await app.forgiven()).toEqual([100000]);
    expect(app.unsaved()).toBe(0);
  });

  it('undone while storage refuses, then forgiven again, is forgiven once', async () => {
    const app = await openLoan();
    await app.openForgive();
    await app.pressForgive();
    app.refuse();
    await app.user.click(screen.getByRole('button', { name: 'Undo' }));
    await app.settle();
    // Still forgiven until the Undo is saved, so there is nothing to forgive.
    expect(screen.queryByRole('button', { name: FORGIVE })).toBeNull();
    await app.mend();
    expect(await app.forgiven()).toEqual([]);
    await app.openForgive();
    app.refuse();
    await app.pressForgive();
    await app.mend();
    expect(await app.forgiven()).toEqual([100000]);
    expect(app.unsaved()).toBe(0);
  });

  it('works again when the write is dropped', async () => {
    const app = await openLoan();
    await app.openForgive();
    app.refuse();
    await app.pressForgive();
    await expectKept(FORGIVE, FORGIVE);
    app.stop();
    const dialog = within(screen.getByRole('dialog', { name: FORGIVE }));
    await waitFor(() => {
      expect(dialog.getByRole('button', { name: FORGIVE })).toBeEnabled();
    });
    expect(dialog.queryByText(KEPT_LINE)).toBeNull();
  });

  it('saved with its answer lost, then opened again, is settled and stays forgiven once', async () => {
    const app = await openLoan();
    await app.openForgive();
    app.loseAnswer();
    await app.pressForgive();
    await app.cancel();
    await app.user.click(await screen.findByRole('button', { name: FORGIVE }));
    expect(await screen.findByText('This loan is already settled.')).toBeVisible();
    await app.retry();
    expect(await app.forgiven()).toEqual([100000]);
  });
});

describe('Respread whose write is kept', () => {
  it('pressed twice leaves one set of Installments, and works again when it is saved', async () => {
    const app = await openLoan();
    app.refuse();
    await app.pressRespread();
    expect(await screen.findByText(KEPT_LINE)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Respread' })).toBeDisabled();
    await app.pressRespread();
    await app.mend();
    expect(await app.waiting()).toEqual(FOUR);
    expect(screen.getByRole('button', { name: 'Respread' })).toBeEnabled();
  });

  it('page left, opened again and pressed again leaves one set', async () => {
    const app = await openLoan();
    app.refuse();
    await app.pressRespread();
    await app.leaveAndReturn();
    await app.pressRespread();
    expect(app.unsaved()).toBe(1);
    await app.mend();
    expect(await app.waiting()).toEqual(FOUR);
    expect(app.unsaved()).toBe(0);
  });

  it('saved with its answer lost, then page opened and pressed again, leaves one set', async () => {
    const app = await openLoan();
    app.loseAnswer();
    await app.pressRespread();
    await app.leaveAndReturn();
    await app.pressRespread();
    await app.retry();
    expect(await app.waiting()).toEqual(FOUR);
    expect(app.unsaved()).toBe(0);
  });
});

it('a kept Forgive and a kept Respread of one Loan do not replace each other', async () => {
  const app = await openLoan();
  app.refuse();
  await app.pressRespread();
  await app.openForgive();
  await app.pressForgive();
  expect(app.unsaved()).toBe(2);
  // Forgiven once, and no Installment waits.
  await app.mend();
  expect(await app.forgiven()).toEqual([100000]);
  expect(await app.waiting()).toEqual([]);
  expect(app.unsaved()).toBe(0);
});

it('a kept Respread of one Loan leaves the button of another Loan on', async () => {
  const app = await openLoan(installmentLoanSeed('l2', HOME_BOOK_ID, 'j'));
  const respread = () => screen.getByRole('button', { name: 'Respread' });
  // Both read before, so that going from one to the other shows no loading page between them.
  await app.go('/plan/loans/l2');
  await app.settle();
  await app.go(PAGE);
  await app.settle();
  app.refuse();
  await app.pressRespread();
  expect(respread()).toBeDisabled();
  await app.go('/plan/loans/l2');
  await app.settle();
  expect(respread()).toBeEnabled();
});
