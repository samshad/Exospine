import { heldLoanActions } from '@/components/domain/held-loan-actions';
import { entrySeed } from '@/db/testing';
import type { CategoryId, CivilDate, Entry, LoanId } from '@/domain';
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
const PATH = '/entries/scheduled';
const LOAN = () => installmentLoanSeed('l1', SHOP.id);
const bills = (...ids: string[]) => entrySeed(ids.map((id) => waiting(id)));
const posted = async (rows: ReturnType<typeof openFiled>['rows']) =>
  (await rows<{ n: number }>("SELECT count(*) AS n FROM entries WHERE status = 'posted'"))[0]?.n;
const payAll = async () => {
  const found = await screen.findByRole('button', { name: 'Pay all due' });
  await waitFor(() => {
    expect(found).toBeEnabled();
  });
  return found;
};
const question = () => screen.findByRole('dialog', { name: TITLE });
const answer = async (user: ReturnType<typeof openFiled>['user'], name: string) => {
  await user.click(within(await question()).getByRole('button', { name }));
};
const NONE_PAID = "Couldn't mark them paid. Nothing was changed.";
/** A month on, so two Installments of the Loan are late. */
const later = () => {
  vi.setSystemTime(new Date('2027-01-12T15:00:00Z'));
};

describe('Pay all due in a filed period', () => {
  it('asks one question for all, before the first write', async () => {
    const { user, rows } = openFiled(PATH, taxSeed(DECEMBER(), ...bills('a', 'b'), ...LOAN()));
    await user.click(await payAll());
    const dialog = await question();
    expect(dialog).toHaveTextContent('3 entries are dated inside');
    expect(dialog).toHaveTextContent('Marking them paid changes that return.');
    // Only the Loan's Principal row is Posted.
    expect(await posted(rows)).toBe(1);
    await answer(user, 'Mark paid anyway');
    expect(await screen.findByText('Paid 3 entries.')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(/Nothing was changed/)).toBeNull();
  });

  it('asks for a run of only Installments, and "Go back" pays nothing, with no toast', async () => {
    later();
    const { user, rows } = openFiled(PATH, taxSeed(DECEMBER(), ...LOAN()));
    await user.click(await payAll());
    expect(await question()).toHaveTextContent('2 entries are dated inside');
    await answer(user, 'Go back');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Pay all due' })).toBeEnabled();
    });
    expect(await posted(rows)).toBe(1);
    expect(screen.queryByText(/Nothing was changed|^Paid/)).toBeNull();
  });

  it.each([
    [['a'], 'Receiving it changes that return.'],
    [['a', 'b'], 'Marking them paid changes that return.'],
  ])('words the incomes %s by their number', async (ids, text) => {
    const income = ids.map((id) => waiting(id, INCOME));
    const { user } = openFiled(PATH, taxSeed(DECEMBER(), ...entrySeed(income)));
    await user.click(await payAll());
    expect(await question()).toHaveTextContent(text);
  });

  it('asks nothing when today is in no filed period', async () => {
    const { user } = openFiled(PATH, taxSeed(taxFiling('q3'), ...bills('a'), ...LOAN()));
    await user.click(await payAll());
    expect(await screen.findByText('Paid 2 entries.')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([
    [
      'a second income',
      () => entrySeed([waiting('a', INCOME), waiting('b', INCOME)]),
      'Receiving it changes that return.',
    ],
    [
      'the only bill, leaving an Installment',
      () => [...bills('b'), ...LOAN()],
      'Marking it paid changes that return.',
    ],
  ])('does not count a plan settled meanwhile: %s', async (_, seed, text) => {
    const { user, rows } = openFiled(PATH, taxSeed(DECEMBER(), ...seed()));
    const run = await payAll();
    await rows("UPDATE entries SET status = 'posted' WHERE id = 'b'");
    await user.click(run);
    expect(await question()).toHaveTextContent(text);
  });

  it('does not count or pay a blocked Installment', async () => {
    const archive = {
      sql: "UPDATE categories SET is_archived = 1 WHERE id = 'cat-transport'",
      params: [],
    };
    const { user, rows } = openFiled(PATH, taxSeed(DECEMBER(), ...bills('b'), ...LOAN(), archive));
    await user.click(await payAll());
    expect(await question()).toHaveTextContent('This entry is dated inside');
    await answer(user, 'Mark paid anyway');
    expect(await screen.findByText(/^Paid 1 entry/)).toBeVisible();
    const left = "SELECT id FROM entries WHERE status = 'scheduled' AND id = 'i2'";
    expect(await rows(left)).toEqual([{ id: 'i2' }]);
  });

  it('does not count or pay an Installment of a Loan with a held payment', async () => {
    let settle: () => void = () => undefined;
    const kept = new Promise<void>((done) => {
      settle = done;
    });
    const held = heldLoanActions.hold([`pay:${'l1' as LoanId}`], kept);
    const { user } = openFiled(PATH, taxSeed(DECEMBER(), ...bills('b'), ...LOAN()));
    await user.click(await payAll());
    expect(await question()).toHaveTextContent('This entry is dated inside');
    await answer(user, 'Mark paid anyway');
    expect(await screen.findByText('Paid 1 entry. 1 could not be paid.')).toBeVisible();
    settle();
    await held;
  });
});

describe('Pay all due that fails', () => {
  it.each([
    [['a', 'b'], NONE_PAID],
    [['a'], "Couldn't mark it paid. Nothing was changed."],
  ])('says nothing was changed when the filings cannot be read (%s)', async (ids, text) => {
    const { user, rows, fail } = openFiled(PATH, taxSeed(DECEMBER(), ...bills(...ids)));
    const run = await payAll();
    fail('tax_filings');
    await user.click(run);
    expect(await screen.findByText(text)).toBeVisible();
    fail('nothing');
    expect(await posted(rows)).toBe(0);
  });

  it('counts both late Installments of one Loan: "them"', async () => {
    later();
    const { user, fail } = openFiled(PATH, taxSeed(...LOAN()));
    const run = await payAll();
    fail('loans');
    await user.click(run);
    expect(await screen.findByText(NONE_PAID)).toBeVisible();
  });

  it('stays quiet when the bills were paid and then an Installment failed', async () => {
    const { user, rows, fail } = openFiled(PATH, taxSeed(...bills('a'), ...LOAN()));
    const run = await payAll();
    fail('loans');
    await user.click(run);
    await waitFor(() => {
      expect(run).toBeEnabled();
    });
    fail('nothing');
    await waitFor(async () => {
      expect(await posted(rows)).toBe(2);
    });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(screen.queryByText(/Nothing was changed/)).toBeNull();
  });

  it('stays quiet when the Save Tracker kept the change', async () => {
    const refuse = {
      sql: "CREATE TRIGGER refuse BEFORE UPDATE ON entries BEGIN SELECT RAISE(ABORT, 'no'); END",
      params: [],
    };
    const { user } = openFiled(PATH, taxSeed(...bills('a'), refuse));
    const run = await payAll();
    await user.click(run);
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(screen.queryByText(/Nothing was changed/)).toBeNull();
  });
});
