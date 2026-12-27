import { setAutoPaySettingStatement } from '@/db/repositories/settings-repository';
import { entrySeed } from '@/db/testing';
import { utcMillis } from '@/domain';
import type { CategoryId, CivilDate, Entry } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openFiled } from './helpers/filed-app';
import { installmentLoanSeed } from './helpers/installment-seed';
import { startClock } from './helpers/schedule-app';
import { purchase, SHOP, taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock); // today is 2026-12-12
afterEach(() => {
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
const DECEMBER = () =>
  taxFiling('dec', { periodStart: day('2026-12-01'), periodEnd: day('2027-01-31') });
const waiting = (id: string, over: Partial<Entry> = {}) =>
  purchase(id, {
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: day('2026-12-10'),
    dueOn: day('2026-12-10'),
    ...over,
  });
const TITLE = 'Change a filed return?';
const INCOME = { direction: 'inflow', categoryId: 'cat-salary' as CategoryId } as const;
const SUBSCRIPTION = {
  scheduleKind: 'subscription',
  repeatEvery: 1,
  repeatUnit: 'monthly',
  seriesId: 's',
  seriesOn: day('2026-12-10'),
} as const;
const NO_AUTO_PAY = setAutoPaySettingStatement('subscriptions', false, utcMillis(1));
const statusOf = async (rows: ReturnType<typeof openFiled>['rows']) =>
  (await rows<{ status: string }>("SELECT status FROM entries WHERE id = 'bill'"))[0]?.status;
const question = () => screen.findByRole('dialog', { name: TITLE });
const button = async (name: string) => {
  const [first] = await screen.findAllByRole('button', { name });
  if (first === undefined) throw new Error(`no button ${name}`);
  return first;
};

describe.each([
  ['/', 'Pay now'],
  ['/entries/scheduled', 'Pay now'],
  ['/entries/subscriptions', 'Pay'],
])('paying one row at %s in a filed period', (path, payLabel) => {
  it.each([
    ['bill', {}, payLabel, 'Marking it paid', 'Mark paid anyway'],
    ['income', INCOME, 'Receive', 'Receiving it', 'Receive anyway'],
  ])('asks about a %s: "Go back" pays nothing', async (_, over, action, doing, confirm) => {
    const row = waiting('bill', { ...SUBSCRIPTION, ...over });
    const { user, rows } = openFiled(path, taxSeed(DECEMBER(), NO_AUTO_PAY, ...entrySeed([row])));
    await user.click(await button(action));
    const first = await question();
    expect(first).toHaveTextContent(`${doing} changes that return.`);
    await user.click(within(first).getByRole('button', { name: 'Go back' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await statusOf(rows)).toBe('scheduled');
    expect(screen.queryByText(/Nothing was changed/)).toBeNull();
    // A second try works.
    await user.click(await button(action));
    await user.click(within(await question()).getByRole('button', { name: confirm }));
    await waitFor(async () => {
      expect(await statusOf(rows)).toBe('posted');
    });
  });
});

describe('paying one row', () => {
  const PATH = '/entries/scheduled';
  const one = (over: Partial<Entry> = {}) =>
    taxSeed(DECEMBER(), ...entrySeed([waiting('bill', over)]));

  it('asks once for two clicks in the same instant', async () => {
    const { user } = openFiled(PATH, one());
    const pay = await button('Pay now');
    pay.click();
    pay.click();
    await user.click(within(await question()).getByRole('button', { name: 'Go back' }));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks nothing when today is in no filed period', async () => {
    const seed = taxSeed(taxFiling('q3'), ...entrySeed([waiting('bill')]));
    const { user, rows } = openFiled(PATH, seed);
    await user.click(await button('Pay now'));
    expect(await screen.findByText('Marked paid.')).toBeVisible();
    expect(await statusOf(rows)).toBe('posted');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks nothing for Skip, which does not read the filings', async () => {
    const { user, rows, fail } = openFiled(PATH, one());
    const skip = await button('Skip');
    // A read of the filings would now fail the write.
    fail('tax_filings');
    await user.click(skip);
    await waitFor(async () => {
      expect(await statusOf(rows)).toBe('skipped');
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lets Skip through after a failed payment', async () => {
    const { user, rows, fail } = openFiled(PATH, one());
    const pay = await button('Pay now');
    fail('tax_filings');
    await user.click(pay);
    await screen.findByText(/Nothing was changed/);
    await user.click(await button('Skip'));
    await waitFor(async () => {
      expect(await statusOf(rows)).toBe('skipped');
    });
  });

  it('stays quiet when a Skip fails', async () => {
    const { user, rows, fail } = openFiled(PATH, one());
    const skip = await button('Skip');
    fail('entries');
    await user.click(skip);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(screen.queryByText(/Nothing was changed/)).toBeNull();
    fail('nothing');
    expect(await statusOf(rows)).toBe('scheduled');
  });

  it.each([
    ['bill', {}, 'Pay now', "Couldn't mark it paid. Nothing was changed."],
    ['income', INCOME, 'Receive', "Couldn't mark it received. Nothing was changed."],
  ])('says a %s was not marked when the filings cannot be read', async (_, over, action, text) => {
    const { user, rows, fail } = openFiled(PATH, one(over));
    const pay = await button(action);
    fail('tax_filings');
    await user.click(pay);
    expect(await screen.findByText(text)).toBeVisible();
    fail('nothing');
    expect(await statusOf(rows)).toBe('scheduled');
  });

  it('says so for a failed Installment, and lets a second try through', async () => {
    const { user, fail } = openFiled(PATH, taxSeed(...installmentLoanSeed('l1', SHOP.id)));
    const pay = await button('Pay now');
    fail('loans');
    await user.click(pay);
    const text = "Couldn't mark it paid. Nothing was changed.";
    expect(await screen.findByText(text)).toBeVisible();
    fail('nothing');
    await user.click(pay);
    expect(await screen.findByText('Payment recorded')).toBeVisible();
  });
});
