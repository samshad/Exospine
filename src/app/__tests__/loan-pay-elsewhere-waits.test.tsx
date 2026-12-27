import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectKept, KEPT_LINE } from './helpers/kept-app';
import { INSTALLMENTS, openLoanPage } from './helpers/loan-action-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

type App = Awaited<ReturnType<typeof openLoanPage>>;
let app: App;

beforeEach(async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  app = await openLoanPage(INSTALLMENTS);
});
afterEach(() => {
  // What still waits is given up, so that the Loan does not stay held for the next test.
  app.stop();
  vi.useRealTimers();
});

/** Pay now on the Scheduled page, on the Installment due on `due`. */
async function payNow(due: string) {
  const buttons = await screen.findAllByRole('button', { name: 'Pay now' });
  const button = buttons.find((one) => one.closest('li')?.textContent.includes(due) === true);
  if (button === undefined) throw new Error(`no Installment due ${due}`);
  await app.user.click(button);
  await app.settle();
}

async function openScheduled() {
  await app.go('/entries/scheduled');
  await screen.findAllByRole('button', { name: 'Pay now' });
  await app.settle();
}

/** Mark paid in the editor of the Installment due 5 Dec. */
async function markPaid() {
  await app.go('/entries/i2');
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await app.user.click(await within(dialog).findByRole('combobox', { name: 'Account' }));
  await app.user.click(await screen.findByRole('option', { name: /Cash/ }));
  await app.settle();
  await app.user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
  await app.settle();
}

/** Record payment on the Loan page, with `amount` typed. */
async function recordPayment(amount: string) {
  await app.go('/plan/loans/l1');
  // The editor asks before it drops what was changed in it.
  const discard = screen.queryByRole('button', { name: 'Discard' });
  if (discard !== null) await app.user.click(discard);
  await screen.findByRole('button', { name: 'Record Payment' });
  await app.settle();
  await app.fill('pay', amount);
}

const waiting = async () =>
  (
    await app.query<{ id: string }>(
      "SELECT id FROM entries WHERE loan_id = 'l1' AND status = 'scheduled' ORDER BY due_on",
    )
  ).map((row) => row.id);

describe('Record payment while an Installment paid elsewhere still waits', () => {
  it.each([
    [
      'Pay now',
      async () => {
        await openScheduled();
        app.refuse();
        await payNow('Dec 5');
      },
    ],
    [
      'Mark paid',
      async () => {
        app.refuse();
        await markPaid();
      },
    ],
  ])('%s: Save is off until it is saved, then a second payment stands', async (_way, pay) => {
    await pay();
    await recordPayment('250');
    await app.press('pay');
    expect(app.unsaved()).toBe(1);
    await expectKept('Pay loan', 'Pay');
    await app.mend();
    expect(await app.stored('pay')).toEqual([25000]);
    expect(await waiting()).toEqual(['i3', 'i4', 'i5']);
    expect(app.amount('pay')).toHaveValue('250');
    expect(app.inDialog('pay').queryByText(KEPT_LINE)).toBeNull();
    await app.press('pay');
    expect(await app.stored('pay')).toEqual([25000, 25000]);
    expect(await waiting()).toEqual(['i4', 'i5']);
  });

  it('stays off while the second of two still waits', async () => {
    await openScheduled();
    const land = app.hold();
    await payNow('Dec 5');
    await payNow('Jan 5');
    // The first is saved; the second, which waited for it, is refused and kept.
    app.refuse();
    land();
    await waitFor(async () => {
      expect(await app.stored('pay')).toEqual([25000]);
    });
    await app.settle();
    expect(app.unsaved()).toBe(1);
    await recordPayment('250');
    await expectKept('Pay loan', 'Pay');
    await app.mend();
    expect(await app.stored('pay')).toEqual([25000, 25000]);
    expect(await waiting()).toEqual(['i4', 'i5']);
    await waitFor(() => {
      expect(app.submit('pay')).toBeEnabled();
    });
  });

  it('can be entered once the payment made elsewhere is given up', async () => {
    await openScheduled();
    app.refuse();
    await payNow('Dec 5');
    await recordPayment('250');
    await expectKept('Pay loan', 'Pay');
    app.stop();
    await waitFor(() => {
      expect(app.submit('pay')).toBeEnabled();
    });
  });
});

describe('What a waiting payment does not block', () => {
  it('Pay now after Record payment: one is stored, and the other says why it is not', async () => {
    await app.fill('pay', '250');
    app.refuse();
    await app.press('pay');
    await app.cancel();
    await openScheduled();
    await payNow('Dec 5');
    expect(app.unsaved()).toBe(2);
    await app.mend();
    expect(await app.stored('pay')).toEqual([25000]);
    expect(await waiting()).toEqual(['i3', 'i4', 'i5']);
    expect(
      await screen.findByText('Already paid. This payment was not recorded.'),
    ).toBeInTheDocument();
  });

  it('two Installments paid with Pay now, one after the other, both stand', async () => {
    await openScheduled();
    app.refuse();
    await payNow('Dec 5');
    await payNow('Jan 5');
    expect(app.unsaved()).toBe(2);
    await app.mend();
    expect(await app.stored('pay')).toEqual([25000, 25000]);
    expect(await waiting()).toEqual(['i4', 'i5']);
  });
});
