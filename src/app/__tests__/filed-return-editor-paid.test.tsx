import { entrySeed } from '@/db/testing';
import type { CivilDate, Entry } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import type * as Sonner from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openFiled } from './helpers/filed-app';
import { installmentLoanSeed, overdrawnInstallmentSeed } from './helpers/installment-seed';
import { setDate, startClock } from './helpers/schedule-app';
import { purchase, SHOP, taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
/** While `on`, a success toast throws: an error that comes after the write. */
const late = vi.hoisted(() => ({ on: false, calls: 0 }));
vi.mock('sonner', async (original) => {
  const real = await original<typeof Sonner>();
  const toast = Object.assign((...args: Parameters<typeof real.toast>) => {
    if (!late.on) return real.toast(...args);
    late.calls += 1;
    throw new Error('late');
  }, real.toast);
  return { ...real, toast };
});
beforeEach(startClock); // today is 2026-12-12
afterEach(() => {
  late.on = false;
  late.calls = 0;
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
const waiting = (id: string, over: Partial<Entry> = {}) =>
  purchase(id, {
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: day('2026-12-10'),
    dueOn: day('2026-12-10'),
    ...over,
  });
const TITLE = 'Change a filed return?';
async function open(id: string, seed: Parameters<typeof openFiled>[1]) {
  const app = openFiled(`/entries/${id}`, seed);
  const editor = await screen.findByRole('dialog', { name: 'Edit entry' });
  const markPaid = await within(editor).findByRole('button', { name: 'Mark paid' });
  return { ...app, editor, markPaid };
}
const openBill = () => open('bill', taxSeed(taxFiling('q3'), ...entrySeed([waiting('bill')])));
const openInstallment = () => open('i2', taxSeed(...installmentLoanSeed('l1', SHOP.id)));
const statusOf = async (rows: ReturnType<typeof openFiled>['rows']) =>
  (await rows<{ status: string }>("SELECT status FROM entries WHERE id = 'bill'"))[0]?.status;
const NOT_PAID = "Couldn't mark it paid. Nothing was changed.";

describe('Mark paid in the editor', () => {
  it('asks when the paid date is in a filed period; "Go back" keeps the editor', async () => {
    const { user, editor, markPaid, rows } = await openBill();
    setDate(editor, '2026-08-10');
    await user.click(markPaid);
    const question = await screen.findByRole('dialog', { name: TITLE });
    expect(question).toHaveTextContent('Marking it paid changes that return.');
    await user.click(within(question).getByRole('button', { name: 'Go back' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
    });
    expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeInTheDocument();
    expect(await statusOf(rows)).toBe('scheduled');
    expect(screen.queryByText(/Nothing was changed/)).toBeNull();
    await user.click(markPaid);
    await user.click(await screen.findByRole('button', { name: 'Mark paid anyway' }));
    await waitFor(async () => {
      expect(await statusOf(rows)).toBe('posted');
    });
  });

  it('asks nothing when the paid date is outside every filed period', async () => {
    const { user, markPaid, rows } = await openBill();
    await user.click(markPaid);
    await waitFor(async () => {
      expect(await statusOf(rows)).toBe('posted');
    });
    expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
  });

  it('says so when it fails before the write', async () => {
    const { user, markPaid, fail } = await openBill();
    fail('tax_filings');
    await user.click(markPaid);
    expect(await screen.findByText(NOT_PAID)).toBeVisible();
  });

  it('stays quiet when a Skip fails', async () => {
    const { user, editor, rows, fail } = await openBill();
    fail('entries');
    await user.click(within(editor).getByRole('button', { name: 'Skip' }));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(screen.queryByText(/Nothing was changed/)).toBeNull();
    fail('nothing');
    expect(await statusOf(rows)).toBe('scheduled');
  });

  it.each([
    ['a bill', 'bill', openBill],
    ['an Installment', 'i2', openInstallment],
  ])('does not deny a payment of %s after it was written', async (_, id, start) => {
    const { user, markPaid, rows } = await start();
    late.on = true;
    await user.click(markPaid);
    await waitFor(() => {
      expect(late.calls).toBeGreaterThan(0);
    });
    await vi.advanceTimersByTimeAsync(1_000);
    const still = `SELECT id FROM entries WHERE status = 'scheduled' AND id = '${id}'`;
    expect(await rows(still)).toEqual([]);
    expect(screen.queryByText(/Nothing was changed/)).toBeNull();
  });

  it('says so when an Installment payment fails', async () => {
    const { user, markPaid, fail } = await openInstallment();
    fail('loans');
    await user.click(markPaid);
    expect(await screen.findByText(NOT_PAID)).toBeVisible();
  });

  it('shows no second toast for a refused Installment', async () => {
    const { user, markPaid } = await open('w2', taxSeed(...overdrawnInstallmentSeed()));
    await user.click(markPaid);
    expect(await screen.findByText(/Only .* left/)).toBeVisible();
    expect(screen.queryByText(/Nothing was changed/)).toBeNull();
  });
});

describe('stopping a schedule in a filed period', () => {
  it('asks nothing: the Entry still waits', async () => {
    const series = waiting('bill', {
      scheduleKind: 'repeating',
      occurredOn: day('2026-12-20'),
      dueOn: day('2026-12-20'),
      repeatEvery: 1,
      repeatUnit: 'monthly',
      seriesId: 's',
      seriesOn: day('2026-12-20'),
    });
    const filed = taxFiling('dec', {
      periodStart: day('2026-12-01'),
      periodEnd: day('2027-01-31'),
    });
    const app = openFiled('/entries/bill', taxSeed(filed, ...entrySeed([series])));
    const editor = await screen.findByRole('dialog', { name: 'Edit entry' });
    const schedule = await within(editor).findByRole('radiogroup', { name: 'Schedule' });
    await app.user.click(within(schedule).getByRole('radio', { name: 'Upcoming' }));
    await app.user.click(within(editor).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await app.rows('SELECT status, schedule_kind, repeat_unit FROM entries')).toEqual([
      { status: 'scheduled', schedule_kind: 'upcoming', repeat_unit: null },
    ]);
  });
});
