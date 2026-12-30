import { saveKeys, type Statement, startDatabase, type StartupResult } from '@/db';
import {
  accountStatement,
  createMemoryClient,
  createMemoryStorage,
  entrySeed,
  fixedOwnership,
  testAccount,
  testEntry,
} from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import type { AccountId, CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { moneyText } from '@/test/money-text';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

function account(id: string, name: string, closed = false): Statement {
  return accountStatement(testAccount({ id: id as AccountId, name, isClosed: closed }));
}

function entry(id: string, amount: number, date: string, inflow: boolean): Statement[] {
  return entrySeed([
    testEntry({
      id: id as EntryId,
      accountId: 'chq' as AccountId,
      amount: amount as MinorUnits,
      occurredOn: date as CivilDate,
      direction: inflow ? 'inflow' : 'outflow',
      categoryId: 'cat-groceries' as CategoryId,
    }),
  ]);
}

// 100.00 in on Dec 1, 20.00 out on Dec 10: $100.00 on Dec 5, $80.00 now.
const SEED = [
  ...ONBOARDED,
  account('chq', 'Chequing'),
  ...entry('in', 10000, '2026-12-01', true),
  ...entry('out', 2000, '2026-12-10', false),
];

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

type MemoryClient = Awaited<ReturnType<typeof createMemoryClient>>;

/** The seeded database, then every later save fails (the seed itself goes through). */
function failingStart(): () => Promise<StartupResult> {
  return async () => {
    let failing = false;
    const result = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient: async (): Promise<MemoryClient> => {
        const real = await createMemoryClient();
        return {
          ...real,
          transaction: (statements) =>
            failing ? Promise.reject(new Error('disk full')) : real.transaction(statements),
        };
      },
      requestPersistence: () => Promise.resolve(),
      storage: createMemoryStorage(),
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
    if (result.kind !== 'ready') return result;
    const seeded = await result.database.tracker.write(saveKeys.preference('seed'), SEED);
    if (!seeded.saved) throw new Error('test seed was not saved');
    failing = true;
    return result;
  };
}

async function openDialog(
  seed: readonly Statement[] = SEED,
  balance = '$80.00 CAD',
  start?: () => Promise<StartupResult>,
) {
  renderApp({ path: '/accounts/chq', seed, ...(start === undefined ? {} : { start }) });
  const user = userEvent.setup();
  await screen.findByText(balance, { selector: 'span.text-4xl' });
  await user.click(screen.getByRole('button', { name: 'Correct balance' }));
  const dialog = await screen.findByRole('dialog', { name: 'Correct balance' });
  await within(dialog).findByText('Balance now');
  return { user, dialog };
}

describe('Correct balance', () => {
  it('shows the account, the balance now and a live difference', async () => {
    const { user, dialog } = await openDialog();
    expect(within(dialog).getByText('Chequing')).toBeInTheDocument();
    expect(within(dialog).getByText('$80.00 CAD')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Counted balance'), '100');
    expect(within(dialog).getByText(moneyText('+$20.00 CAD'))).toBeInTheDocument();
  });

  it.each([
    ['keeps', 888_888_888, '$8,888,888.88 CAD', false],
    ['shrinks', 8_888_888_888, '$88,888,888.88 CAD', true],
  ])('%s the balance on a phone at %i Minor Units', async (_name, amount, text, small) => {
    const seed = [
      ...ONBOARDED,
      account('chq', 'Chequing'),
      ...entry('in', amount, '2026-12-01', true),
    ];
    const { dialog } = await openDialog(seed, text);
    const balance = within(dialog).getByText(text);
    expect(balance).toHaveClass('text-3xl');
    expect(balance.classList.contains('max-sm:text-lg')).toBe(small);
  });

  it('corrects today up and down and updates the details', async () => {
    const { user, dialog } = await openDialog();
    await user.type(within(dialog).getByLabelText('Counted balance'), '100');
    await user.click(within(dialog).getByRole('button', { name: 'Correct balance' }));
    expect(await screen.findByText('Balance corrected — $100.00 CAD')).toBeInTheDocument();
    expect(await screen.findByText('$100.00 CAD', { selector: 'span.text-4xl' })).toBeVisible();
    const corrections = screen.getByText('Balance corrections').parentElement;
    expect(corrections).toHaveTextContent('In $20.00 CAD');

    await user.click(screen.getByRole('button', { name: 'Correct balance' }));
    const again = await screen.findByRole('dialog', { name: 'Correct balance' });
    await within(again).findByText('Balance now');
    await user.type(within(again).getByLabelText('Counted balance'), '40');
    expect(within(again).getByText(moneyText('−$60.00 CAD'))).toBeInTheDocument();
    await user.click(within(again).getByRole('button', { name: 'Correct balance' }));
    expect(await screen.findByText('Balance corrected — $40.00 CAD')).toBeInTheDocument();
    expect(await screen.findByText('$40.00 CAD', { selector: 'span.text-4xl' })).toBeVisible();
    expect(screen.getByText('Balance corrections').parentElement).toHaveTextContent(
      moneyText('Out −$60.00 CAD'),
    );
  });

  it('measures a past date against that day and keeps later Entries', async () => {
    const { user, dialog } = await openDialog();
    fireEvent.change(within(dialog).getByLabelText('Pick a date'), {
      target: { value: '2026-12-05' },
    });
    expect(await within(dialog).findByText('Balance on Dec 5, 2026')).toBeInTheDocument();
    expect(await within(dialog).findByText('$100.00 CAD')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Counted balance'), '120');
    expect(within(dialog).getByText(moneyText('+$20.00 CAD'))).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Correct balance' }));
    // 80.00 now + 20.00 on Dec 5 = 100.00; the Dec 10 Entry still counts.
    expect((await screen.findAllByText('Balance corrected — $100.00 CAD')).length).toBeGreaterThan(
      0,
    );
  });

  it('records nothing when the count matches', async () => {
    const { user, dialog } = await openDialog();
    await user.type(within(dialog).getByLabelText('Counted balance'), '80');
    await user.click(within(dialog).getByRole('button', { name: 'Correct balance' }));
    expect(await screen.findByText('Balance already matches')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Correct balance' })).not.toBeInTheDocument();
    expect(screen.getByText('Balance corrections').parentElement).toHaveTextContent(
      'In $0.00 CAD · Out $0.00 CAD',
    );
    expect(screen.getByText('$80.00 CAD', { selector: 'span.text-4xl' })).toBeVisible();
  });

  it('refuses a future date and keeps the dialog open', async () => {
    const { user, dialog } = await openDialog();
    await user.type(within(dialog).getByLabelText('Counted balance'), '100');
    fireEvent.change(within(dialog).getByLabelText('Pick a date'), {
      target: { value: '2026-12-20' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Correct balance' }));
    expect(
      within(dialog).getByText("A counted balance can't be in the future."),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Pick a date')).toHaveAccessibleDescription(
      "A counted balance can't be in the future.",
    );
    expect(screen.getByRole('dialog', { name: 'Correct balance' })).toBeInTheDocument();
  });

  it('starts the negative switch from the sign of the balance until touched', async () => {
    const { user, dialog } = await openDialog(
      [...ONBOARDED, account('chq', 'Chequing'), ...entry('out', 5000, '2026-12-10', false)],
      moneyText('−$50.00 CAD'),
    );
    const negative = within(dialog).getByRole('switch', { name: 'Negative amount' });
    expect(negative).toBeChecked();
    await user.click(negative);
    expect(negative).not.toBeChecked();
  });

  it('records what a Credit Card at 0.00 owes without a touch on the switch', async () => {
    const card = testAccount({ id: 'chq' as AccountId, name: 'Visa', type: 'credit-card' });
    const { user, dialog } = await openDialog([...ONBOARDED, accountStatement(card)], '$0.00 CAD');
    const negative = within(dialog).getByRole('switch', { name: 'Negative amount' });
    expect(negative).toBeChecked();
    await user.type(within(dialog).getByLabelText('Counted balance'), '1200');
    expect(within(dialog).getByText(moneyText('−$1,200.00 CAD'))).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Correct balance' }));
    expect(
      await screen.findByText(moneyText('Balance corrected — −$1,200.00 CAD')),
    ).toBeInTheDocument();
    expect(screen.getByText('Balance corrections').parentElement).toHaveTextContent(
      moneyText('Out −$1,200.00 CAD'),
    );
  });

  it('keeps the dialog open and says that the change is retried when the save is kept', async () => {
    const { user, dialog } = await openDialog(SEED, '$80.00 CAD', failingStart());
    await user.type(within(dialog).getByLabelText('Counted balance'), '100');
    await user.click(within(dialog).getByRole('button', { name: 'Correct balance' }));
    expect(await within(dialog).findByText('1 change not saved. Retrying…')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Correct balance' })).toBeInTheDocument();
  });

  it('is not offered on a Closed account', async () => {
    renderApp({ path: '/accounts/chq', seed: [...ONBOARDED, account('chq', 'Chequing', true)] });
    await screen.findByRole('link', { name: 'Account info' });
    expect(screen.queryByRole('button', { name: 'Correct balance' })).not.toBeInTheDocument();
  });
});
