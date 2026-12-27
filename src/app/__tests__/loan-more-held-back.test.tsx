/** What a person reads when Lend more or Borrow more was not recorded, or could not be checked. */
import type { Statement } from '@/db';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectKept } from './helpers/kept-app';
import { DIALOGS, FLEXIBLE, LENT, openLoanPage } from './helpers/loan-action-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

type App = Awaited<ReturnType<typeof openLoanPage>>;
let opened: App | undefined;

beforeEach(() => {
  vi.useFakeTimers({
    shouldAdvanceTime: true,
    toFake: ['Date', 'setTimeout', 'clearTimeout'],
  });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  // What still waits is given up, so that no Loan stays held for the next test.
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const PRINCIPAL = 100000;
const LENT_LOST =
  'The money you lent was not recorded. Look at this loan before you record it again.';
const BORROWED_LOST =
  'The money you borrowed was not recorded. Look at this loan before you record it again.';
const UNCHECKED = "Couldn't check if this was saved. Look at this loan before you do it again.";
const PAYMENT_UNCHECKED =
  "Couldn't check if this payment was saved. Look at your payments before you record it again.";

const sideBecomes = (direction: 'lent' | 'borrowed'): Statement => ({
  sql: "UPDATE loans SET direction = ?, updated_at = updated_at + 1 WHERE id = 'l1'",
  params: [direction],
});

async function openPage(seed: readonly Statement[]) {
  opened = await openLoanPage(seed);
  return opened;
}

const CASES = [
  ['lend', LENT, 'borrowed', LENT_LOST],
  ['more', FLEXIBLE, 'lent', BORROWED_LOST],
] as const;

const TO_EUR: Statement = {
  sql: "UPDATE loans SET currency = 'EUR', updated_at = updated_at + 1 WHERE id = 'l1'",
};

describe.each(CASES)('"%s" on a Loan that changed side', (which, seed, side, text) => {
  it.each([
    ['side', sideBecomes(side)],
    ['currency', TO_EUR],
  ])('says so when the %s changed before the press, unseen', async (_, change) => {
    const app = await openPage(seed);
    await app.fill(which, '300');
    await app.meanwhile([change]);
    await app.press(which);
    expect(await screen.findAllByText(text)).toHaveLength(1);
    expect(screen.getByRole('dialog')).toContainElement(screen.getByText(text));
    expect(await app.stored(which)).toEqual([PRINCIPAL]);
    expect(app.unsaved()).toBe(0);
  });

  it.each(['closed', 'open'])('says so when it had waited, with the dialog %s', async (dialog) => {
    const app = await openPage(seed);
    await app.fill(which, '300');
    app.refuse();
    await app.press(which);
    await expectKept(DIALOGS[which].title, DIALOGS[which].submit);
    if (dialog === 'closed') await app.cancel();
    await app.meanwhile([sideBecomes(side)]);
    await app.mend();
    expect(await screen.findAllByText(text)).toHaveLength(1);
    // As the payment dialog: nothing waits any more, so it closes and the toast says why.
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await app.stored(which)).toEqual([PRINCIPAL]);
    expect(app.unsaved()).toBe(0);
  });

  it('says so in the dialog when nothing had to wait', async () => {
    const app = await openPage(seed);
    await app.fill(which, '300');
    app.changeBefore(sideBecomes(side));
    await app.press(which);
    expect(await screen.findAllByText(text)).toHaveLength(1);
    expect(screen.getByRole('dialog')).toContainElement(screen.getByText(text));
    expect(await app.stored(which)).toEqual([PRINCIPAL]);
  });
});

it('says nothing when it had waited and the Loan only got a new name', async () => {
  const app = await openPage(LENT);
  await app.fill('lend', '300');
  app.refuse();
  await app.press('lend');
  await app.cancel();
  await app.meanwhile([
    { sql: "UPDATE loans SET name = 'Kim', updated_at = updated_at + 1 WHERE id = 'l1'" },
  ]);
  await app.mend();
  expect(await app.stored('lend')).toEqual([30000, PRINCIPAL]);
  expect(screen.queryByText(/not recorded|Couldn't/)).toBeNull();
});

it.each([
  ['lend', LENT, UNCHECKED],
  ['more', FLEXIBLE, UNCHECKED],
  ['pay', FLEXIBLE, PAYMENT_UNCHECKED],
] as const)('"%s" that could not be checked closes and says to look', async (which, seed, text) => {
  const app = await openPage(seed);
  await app.fill(which, '300');
  app.failNext(3);
  await app.press(which);
  await act(() => vi.advanceTimersByTimeAsync(1500));
  expect(await screen.findAllByText(text)).toHaveLength(1);
  expect(screen.queryAllByText(/^Couldn't check/)).toHaveLength(1);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(await app.stored(which)).toContain(30000);
});
