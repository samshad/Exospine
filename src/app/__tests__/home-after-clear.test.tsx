import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearDeviceStatements, type Database, type Statement } from '@/db';
import { bookSeed, testBook } from '@/db/testing';
import type { BookId } from '@/domain';

import { controlledStart } from './helpers/controlled-start';
import { CATALOG } from './helpers/loan-editor-setup';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const STUDIO = testBook({ id: 'studio' as BookId, name: 'Studio', sortOrder: 0 });

/** The app on a Device that was cleared and then went through first run again. */
function openCleared(path: string, extra: readonly Statement[] = []) {
  const c = controlledStart([...clearDeviceStatements(), ...ONBOARDED, ...CATALOG, ...extra]);
  let database: Database | null = null;
  renderApp({
    path,
    start: async () => {
      const result = await c.start();
      if (result.kind === 'ready') database = result.database;
      return result;
    },
  });
  const bookOf = async (table: 'loans' | 'budgets') => {
    if (database === null) throw new Error('database not open');
    return database.client.query(`SELECT book_id FROM ${table}`);
  };
  return { bookOf, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

const save = () => screen.getByRole('button', { name: /^Save$/ });

async function fillLoan(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('dialog', { name: 'New loan' });
  await user.type(await screen.findByLabelText('Loan name'), 'Bike');
  await user.type(screen.getByLabelText('Loan amount'), '1200');
  await user.click(
    screen.getByRole('radio', { name: 'Not from my accounts (e.g. I paid their bill)' }),
  );
  await user.click(screen.getByRole('button', { name: 'Repayments' }));
  await user.click(screen.getByRole('radio', { name: 'Installments' }));
  await user.click(screen.getByRole('button', { name: '12 months' }));
}

/** The control: the same steps with Home put back by hand, so the steps themselves are known good. */
const HOME_BY_HAND: Statement = {
  sql: `INSERT OR IGNORE INTO books (id, name, kind, is_default, created_at, updated_at)
    VALUES ('home', 'Home', 'personal', 1, 0, 0)`,
};

describe.each([
  { state: 'as the clear leaves it', home: [] },
  { state: 'control, Home put back by hand', home: [HOME_BY_HAND] },
])('new items after "Clear this Device" (#689), $state', ({ home }) => {
  it('a new Loan can be saved, in Home', async () => {
    const { user, bookOf } = openCleared('/plan/loans/new', home);
    await fillLoan(user);
    expect(save()).toBeEnabled();
    await user.click(save());
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(await bookOf('loans')).toEqual([{ book_id: 'home' }]);
  });

  it('a new Loan starts in Home, not in the business Book', async () => {
    const { user, bookOf } = openCleared('/plan/loans/new', [...home, ...bookSeed([STUDIO])]);
    await fillLoan(user);
    await user.click(save());
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(await bookOf('loans')).toEqual([{ book_id: 'home' }]);
  });

  it('a new Budget can be saved, in Home', async () => {
    const { user, bookOf } = openCleared('/plan/budgets/new', home);
    await screen.findByRole('dialog', { name: 'New budget' });
    await user.type(await screen.findByLabelText('Budget name'), 'Fuel');
    await user.type(screen.getByLabelText('Amount'), '120');
    expect(save()).toBeEnabled();
    await user.click(save());
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(await bookOf('budgets')).toEqual([{ book_id: 'home' }]);
  });
});
