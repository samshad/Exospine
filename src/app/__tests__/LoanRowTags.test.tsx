import type { Statement } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { loanStatement, testLoan } from '@/db/testing/loan-fixture';
import type { BudgetId, CivilDate, EntryId, EntryKind, LoanId, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const width = window.innerWidth;
beforeEach(() => {
  // The narrow phone width (rule 12): tags wrap, nothing is hidden.
  window.innerWidth = 360;
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  window.innerWidth = width;
  vi.useRealTimers();
});

const day = (text: string) => text as CivilDate;
const LOAN = testLoan({ id: 'l-car' as LoanId, name: 'Car loan', direction: 'borrowed' });
const KINDS: readonly [EntryKind, string, string][] = [
  ['loan-principal', 'Car principal', 'Loan'],
  ['loan-payment', 'Car payment', 'Loan payment'],
  ['loan-forgiveness', 'Car forgiven', 'Forgiven'],
];
const loanRows = (over: Partial<ReturnType<typeof testEntry>> = {}) =>
  KINDS.map(([kind, title], index) =>
    testEntry({
      id: `e${String(index)}` as EntryId,
      kind,
      title,
      loanId: 'l-car',
      amount: 1000 as MinorUnits,
      occurredOn: day('2026-12-05'),
      ...over,
    }),
  );
const PLAIN = testEntry({
  id: 'plain' as EntryId,
  title: 'Plain row',
  occurredOn: day('2026-12-05'),
});

function open(
  path: string,
  rows: readonly ReturnType<typeof testEntry>[],
  extra: Statement[] = [],
) {
  renderApp({
    path,
    seed: [...ONBOARDED, loanStatement(LOAN), ...extra, ...entrySeed([...rows, PLAIN])],
  });
}

async function expectTags(scope: () => Promise<HTMLElement> | HTMLElement) {
  const region = await scope();
  for (const [, title, tag] of KINDS) {
    const row = await within(region).findByRole('button', { name: new RegExp(title) });
    expect(within(row).getByText(tag)).toBeVisible();
  }
  const plain = within(region).getByRole('button', { name: /Plain row/ });
  for (const [, , tag] of KINDS) expect(within(plain).queryByText(tag)).toBeNull();
}

describe('Loan row tags (story 112)', () => {
  it('tags loan rows on Entries', async () => {
    open('/entries', loanRows());
    await expectTags(() =>
      screen.findByRole('heading', { name: 'Entries' }).then(() => document.body),
    );
  });

  it('tags loan rows on Account details', async () => {
    open('/accounts/default', loanRows());

    await expectTags(() => screen.findByRole('region', { name: 'Entries' }));
  });

  it('tags loan rows on a Budget counted list', async () => {
    open('/plan/budgets/food', loanRows({ categoryId: 'cat-groceries' as never }), [
      budgetStatement(
        testBudget({
          id: 'food' as BudgetId,
          name: 'Food',
          startDate: day('2026-12-01'),
          countLoanEntries: true,
        }),
      ),
    ]);
    await expectTags(() => screen.findByRole('region', { name: 'Entries' }));
  });

  it('tags loan rows on Recent activity', async () => {
    open('/', loanRows());
    await expectTags(() => screen.findByRole('region', { name: 'Recent Activity' }));
  });

  it('tags a waiting Installment on Scheduled', async () => {
    const installment = testEntry({
      id: 'inst' as EntryId,
      kind: 'loan-payment',
      title: 'Car instalment',
      loanId: 'l-car',
      categoryId: null,
      status: 'scheduled',
      scheduleKind: 'upcoming',
      amount: 1000 as MinorUnits,
      occurredOn: day('2026-12-10'),
      dueOn: day('2026-12-10'),
    });
    open('/entries/scheduled', [installment]);
    expect(await screen.findByText('Car instalment')).toBeVisible();
    expect(screen.getByText('Loan payment')).toBeVisible();
  });
});
