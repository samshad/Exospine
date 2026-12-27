import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectKept, KEPT_LINE } from './helpers/kept-app';
import {
  DIALOGS,
  FLEXIBLE,
  INSTALLMENTS,
  LENT,
  type LoanDialog,
  openLoanPage,
} from './helpers/loan-action-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

type App = Awaited<ReturnType<typeof openLoanPage>>;
let opened: App | undefined;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  // What still waits is given up, so that no Loan stays held for the next test.
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const PRINCIPAL = 100000;

async function openPage(seed: Parameters<typeof openLoanPage>[0] = FLEXIBLE) {
  opened = await openLoanPage(seed);
  return opened;
}

/** The dialog with `amount` in it, pressed while storage refuses. */
async function openKept(which: LoanDialog, amount: string, seed = FLEXIBLE) {
  const app = await openPage(seed);
  await app.fill(which, amount);
  app.refuse();
  await app.press(which);
  await expectKept(DIALOGS[which].title, DIALOGS[which].submit);
  return app;
}

async function goToLoan(app: App, id: string) {
  await app.go(`/plan/loans/${id}`);
  await screen.findByRole('button', { name: 'Record Payment' });
  await app.settle();
}

describe('The same action of a Loan while the first still waits', () => {
  it.each([
    ['A payment on a Flexible Loan', 'pay', '100', FLEXIBLE, [10000]],
    ['A part payment on an Installments Loan', 'pay', '100', INSTALLMENTS, [10000]],
    ['A whole Installment', 'pay', '250', INSTALLMENTS, [25000]],
    ['Borrow more', 'more', '100', FLEXIBLE, [10000, PRINCIPAL]],
    ['Lend more', 'lend', '100', LENT, [10000, PRINCIPAL]],
  ] as const)(
    '%s, pressed again in a dialog opened later, is stored once',
    async (_what, which, amount, seed, stored) => {
      const app = await openKept(which, amount, [...seed]);
      await app.cancel();
      await app.fill(which, amount);
      await app.press(which);
      await app.user.type(app.amount(which), '{Enter}');
      await app.settle();
      expect(app.unsaved()).toBe(1);
      await expectKept(DIALOGS[which].title, DIALOGS[which].submit);
      await app.mend();
      expect(await app.stored(which)).toEqual(stored);
    },
  );

  it('waits after the page was left and opened again', async () => {
    const app = await openKept('pay', '100');
    await app.go('/plan/loans');
    await app.settle();
    await goToLoan(app, 'l1');
    await app.fill('pay', '40');
    await expectKept('Pay loan', 'Pay');
  });

  it('can be entered once the first is saved, and both stand', async () => {
    const app = await openKept('pay', '100');
    await app.cancel();
    await app.fill('pay', '40');
    await expectKept('Pay loan', 'Pay');
    await app.mend();
    // The late save leaves this dialog open, with what was typed in it.
    expect(app.amount('pay')).toHaveValue('40');
    expect(app.inDialog('pay').queryByText(KEPT_LINE)).toBeNull();
    await app.press('pay');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.stored('pay')).toEqual([4000, 10000]);
  });

  it('can be entered once the first is given up', async () => {
    const app = await openKept('pay', '100');
    await app.cancel();
    await app.fill('pay', '40');
    await expectKept('Pay loan', 'Pay');
    app.stop();
    await waitFor(() => {
      expect(app.submit('pay')).toBeEnabled();
    });
    expect(app.inDialog('pay').queryByText(KEPT_LINE)).toBeNull();
    expect(app.amount('pay')).toHaveValue('40');
  });

  it('waits while slow storage has not answered, without the line', async () => {
    const app = await openPage();
    await app.fill('pay', '100');
    const land = app.hold();
    await app.press('pay');
    await goToLoan(app, 'l2');
    await goToLoan(app, 'l1');
    await app.fill('pay', '40');
    expect(app.submit('pay')).toBeDisabled();
    expect(screen.queryByText(KEPT_LINE)).toBeNull();
    land();
    await waitFor(() => {
      expect(app.submit('pay')).toBeEnabled();
    });
    expect(app.amount('pay')).toHaveValue('40');
    expect(await app.stored('pay')).toEqual([10000]);
  });
});

describe('What a waiting Loan action does not block', () => {
  it.each([
    ['pay', 'more'],
    ['more', 'pay'],
  ] as const)('a waiting "%s" leaves "%s" of the same Loan on', async (first, second) => {
    const app = await openKept(first, '100');
    await app.cancel();
    await app.fill(second, '40');
    expect(app.submit(second)).toBeEnabled();
    expect(app.inDialog(second).queryByText(KEPT_LINE)).toBeNull();
    await app.press(second);
    expect(app.unsaved()).toBe(2);
    await app.mend();
    const [paid, more] = first === 'pay' ? [10000, 4000] : [4000, 10000];
    expect(await app.stored('pay')).toEqual([paid]);
    expect(await app.stored('more')).toEqual([more, PRINCIPAL]);
  });

  it('a payment of another Loan', async () => {
    const app = await openKept('pay', '100');
    await goToLoan(app, 'l2');
    await app.fill('pay', '40');
    expect(app.submit('pay')).toBeEnabled();
    await app.press('pay');
    await app.mend();
    expect(await app.stored('pay')).toEqual([10000]);
    expect(await app.stored('pay', 'l2')).toEqual([4000]);
  });
});

it('one press on slow storage stores one payment and closes the dialog', async () => {
  const app = await openPage();
  await app.fill('pay', '100');
  const land = app.hold();
  await app.press('pay');
  land();
  expect(await screen.findByText('Payment recorded')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(await app.stored('pay')).toEqual([10000]);
});

it('a refused payment frees the button at once', async () => {
  const app = await openPage();
  await app.fill('pay', '100');
  // Another tab lowers the Loan to 50.00.
  await app.meanwhile([{ sql: "UPDATE entries SET amount = 5000 WHERE id = 'l1-p'" }]);
  await app.press('pay');
  expect(await app.stored('pay')).toEqual([]);
  await app.type('pay', '40');
  expect(app.submit('pay')).toBeEnabled();
  await app.press('pay');
  expect(await app.stored('pay')).toEqual([4000]);
});
