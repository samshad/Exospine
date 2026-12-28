import { entrySeed, testEntry } from '@/db/testing';
import { loanStatement, testLoan } from '@/db/testing/loan-fixture';
import type { CategoryId, EntryId, LoanId, MinorUnits } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const SEED = [
  ...ONBOARDED,
  loanStatement(
    testLoan({
      id: 'l-car' as LoanId,
      name: 'Car loan',
      direction: 'borrowed',
      principal: 10000 as MinorUnits,
      countedCategoryId: 'cat-transport' as CategoryId,
    }),
  ),
  ...entrySeed([
    testEntry({
      id: 'p1' as EntryId,
      title: 'Car payment',
      kind: 'loan-payment',
      loanId: 'l-car',
      accountId: null,
      categoryId: 'cat-transport' as CategoryId,
      amount: 2000 as MinorUnits,
    }),
  ]),
];

async function editorWithoutAccount() {
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  const picker = await within(dialog).findByRole('combobox', { name: 'Account' });
  await waitFor(() => {
    expect(picker).toHaveTextContent('Choose an account');
  });
  expect(within(dialog).queryByText(/Account missing/)).toBeNull();
}

async function backAsksNothing(router: ReturnType<typeof renderApp>['router']) {
  await act(() => router.navigate(-1));
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: 'Edit entry' })).toBeNull();
  });
  expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
  expect(router.state.location.pathname).toBe('/entries');
}

describe('A saved Loan Payment with no Account (#696 P3)', () => {
  it('opens with "Choose an account", again after Back and after a Reload, unchanged', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const first = renderApp({ path: '/entries', seed: SEED });
    const open = async () => user.click(await screen.findByRole('button', { name: /Car payment/ }));

    await open();
    await editorWithoutAccount();
    await backAsksNothing(first.router);

    await open();
    await editorWithoutAccount();

    first.unmount();
    const reloaded = renderApp({ path: '/entries/p1', from: '/entries', seed: SEED });
    await editorWithoutAccount();
    await backAsksNothing(reloaded.router);
  });
});
