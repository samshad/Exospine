/** What the person reads after the Undo of closing an Account whose Loan has changed since. */
import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import { openKeptApp } from './helpers/kept-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({
    shouldAdvanceTime: true,
    toFake: ['Date', 'setTimeout', 'clearTimeout'],
  });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const ONE =
  'Chequing is open again. 1 installment stayed in Recently Deleted because its loan has changed.';
const FOUR =
  'Chequing is open again. 4 installments stayed in Recently Deleted because their loan has changed.';
const UNCHECKED = "Couldn't check the undo. Look at Chequing and at Recently Deleted.";
/** The Undo reads the group with it, and so does the check after the write. */
const GROUP_READ = 'WHERE group_id = ?';

/** Chequing with 4 waiting Installments was just closed; the first `stops` of them were stopped. */
async function closed(stops: number) {
  const app = await openKeptApp('/accounts/chq', [
    accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
    ...installmentLoanSeed(),
    { sql: "UPDATE loans SET account_id = 'chq'" },
    { sql: "UPDATE entries SET account_id = 'chq' WHERE status = 'scheduled'" },
  ]);
  await app.user.click(await screen.findByRole('button', { name: 'Close' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Close "Chequing"?' }));
  const picks = dialog.getAllByRole('combobox');
  expect(picks).toHaveLength(4);
  for (const pick of picks.slice(0, stops)) {
    await app.user.click(pick);
    await app.user.click(await screen.findByRole('option', { name: 'Stop' }));
  }
  await app.user.click(dialog.getByRole('button', { name: 'Close' }));
  await screen.findByText('Closed Chequing.');
  const isClosed = async () =>
    (await app.query<{ n: number }>("SELECT is_closed AS n FROM accounts WHERE id = 'chq'"))[0]?.n;
  expect(await isClosed()).toBe(1);
  return {
    ...app,
    isClosed,
    /** The person archives the Loan while the Undo is still offered. */
    archiveLoan: () =>
      app.meanwhile([
        { sql: `UPDATE loans SET is_archived = 1, updated_at = ${String(Date.now() + 1)}` },
      ]),
    pressUndo: async () => {
      await app.user.click(screen.getByRole('button', { name: 'Undo' }));
      await app.settle();
    },
  };
}

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const expectNotSaidClosed = () => {
  expect(screen.queryByText(/stays closed/)).toBeNull();
};
const expectNothingStayed = () => {
  expect(screen.queryByText(/is open again/)).toBeNull();
  expectNotSaidClosed();
};

describe('Undo of closing an Account', () => {
  it.each([
    [1, ONE],
    [4, FOUR],
  ])('says that %i stayed because the Loan has changed', async (stops, text) => {
    const app = await closed(stops);
    await app.archiveLoan();
    await app.pressUndo();
    expect(await screen.findByText(text)).toBeVisible();
    expectNotSaidClosed();
    expect(await app.isClosed()).toBe(0);
  });

  it('says nothing more when all came back', async () => {
    const app = await closed(4);
    await app.pressUndo();
    expect(await screen.findByRole('button', { name: 'Close' })).toBeVisible();
    expectNothingStayed();
    expect(await app.isClosed()).toBe(0);
  });

  it('says what stayed once an Undo that waited is saved', async () => {
    const app = await closed(4);
    await app.archiveLoan();
    app.refuse();
    await app.pressUndo();
    expectNothingStayed();
    expect(await app.isClosed()).toBe(1);
    await app.mend();
    expect(await screen.findByText(FOUR)).toBeVisible();
    expectNotSaidClosed();
    expect(await app.isClosed()).toBe(0);
  });

  it('stays quiet when all came back in an Undo that waited', async () => {
    const app = await closed(4);
    app.refuse();
    await app.pressUndo();
    await app.mend();
    expect(await app.isClosed()).toBe(0);
    expectNothingStayed();
  });

  it('asks to look when the check after the write fails three times', async () => {
    const app = await closed(4);
    app.failNext(3, GROUP_READ, 1);
    await app.pressUndo();
    await pass(2000);
    expect(await screen.findByText(UNCHECKED)).toBeVisible();
    expectNothingStayed();
    expect(await app.isClosed()).toBe(0);
  });

  it('asks to look when that check fails after an Undo that waited', async () => {
    const app = await closed(4);
    app.refuse();
    await app.pressUndo();
    app.failNext(3, GROUP_READ);
    await app.mend();
    await pass(2000);
    expect(await screen.findByText(UNCHECKED)).toBeVisible();
    expectNothingStayed();
    expect(await app.isClosed()).toBe(0);
  });

  it('says that the Account stays closed when nothing was written', async () => {
    const app = await closed(4);
    app.failNext(1, GROUP_READ);
    await app.pressUndo();
    expect(await screen.findByText("Couldn't undo. Chequing stays closed.")).toBeVisible();
    expect(await app.isClosed()).toBe(1);
  });
});
