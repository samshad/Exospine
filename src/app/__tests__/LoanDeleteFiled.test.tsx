/** "Change a filed return?" for the delete of a store-financed Loan, on the three screens (#710). */
import { bookSeed, testBook } from '@/db/testing';
import type { BookId, CivilDate } from '@/domain';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openLoanEditor, savedLoan } from './helpers/loan-editor-setup';
import { startClock } from './helpers/schedule-app';
import { TAX_ON } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock); // today is 2026-12-12
afterEach(() => {
  vi.useRealTimers();
});

const QUESTION = 'Change a filed return?';
const BIZ = 'biz' as BookId;
const PLACES = [
  ['the Loan page', '/plan/loans/loan-1', 'Delete'],
  ['the Manage list', '/plan/loans/manage', 'Delete loan'],
  ['the editor', '/plan/loans/loan-1/edit', 'Delete'],
] as const;

async function open(path: string, name: string) {
  const app = openLoanEditor(path, [
    TAX_ON,
    ...bookSeed([testBook({ id: BIZ, name: 'Biz', kind: 'business' })]),
    ...savedLoan({ direction: 'borrowed', bookId: BIZ, countedCategoryId: null }),
    {
      sql: "UPDATE entries SET tax_amount = ?, tax_is_manual = 1 WHERE kind = 'loan-principal'",
      params: [15000],
    },
    taxFiling('q4', {
      periodStart: '2026-10-01' as CivilDate,
      periodEnd: '2026-12-31' as CivilDate,
    }),
  ]);
  const button = await screen.findByRole('button', { name });
  return { ...app, button };
}

const questionGone = () =>
  waitFor(() => {
    expect(screen.queryByText(QUESTION)).toBeNull();
  });
const toasts = () =>
  [...document.querySelectorAll('[data-sonner-toast]')].map((toast) => toast.textContent);

describe.each(PLACES)('Delete of a Loan with a filed start from %s', (_, path, name) => {
  it('"Go back" is quiet, and two presses ask once and delete once', async () => {
    const { user, loans, router, button } = await open(path, name);
    await user.click(button);
    await user.click(await screen.findByRole('button', { name: 'Go back' }));
    await questionGone();
    expect(toasts()).toEqual([]);
    expect(await loans()).toHaveLength(1);
    expect(router.state.location.pathname).toBe(path);

    await user.dblClick(button);
    await screen.findByRole('dialog', { name: QUESTION });
    const dialog = screen.getByRole('dialog', { name: QUESTION });
    await user.click(
      [...dialog.querySelectorAll('button')].find((b) => /delete/iu.test(b.textContent)) ?? dialog,
    );
    await waitFor(async () => {
      expect(await loans()).toEqual([]);
    });
    await screen.findByText('Deleted "Loan to Sam"');
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(toasts()).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await loans()).toHaveLength(1);
    });
    expect(screen.queryByText(QUESTION)).toBeNull();
  });
});

it('a page left while the question is open deletes nothing and says nothing', async () => {
  const { user, loans, router, button } = await open('/plan/loans/loan-1', 'Delete');
  await user.click(button);
  await screen.findByRole('dialog', { name: QUESTION });
  await act(() => router.navigate('/plan'));
  await questionGone();
  expect(await loans()).toHaveLength(1);
  expect(toasts()).toEqual([]);
});

it('a read that fails after the yes shows one error and deletes nothing', async () => {
  const { c, user, loans, button } = await open('/plan/loans/loan-1', 'Delete');
  await user.click(button);
  const dialog = await screen.findByRole('dialog', { name: QUESTION });
  c.control.failReads = /SELECT kind, status FROM entries WHERE loan_id/u;
  await user.click(
    [...dialog.querySelectorAll('button')].find((b) => /delete/iu.test(b.textContent)) ?? dialog,
  );
  await waitFor(() => {
    expect(toasts()).toHaveLength(1);
  });
  c.control.failReads = null;
  expect(await loans()).toHaveLength(1);
});
