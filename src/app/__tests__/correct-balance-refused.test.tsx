/** Correct balance: what a refused correction says, open and closed, and what the next press does. */
import type { Statement } from '@/db';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ARCHIVE_STUDIO,
  chequing,
  CORRECTION_CHECK,
  EIGHTY,
  entryIn,
  inStudio,
  NAME,
  openCorrectBalance,
  studio,
  threeTries,
  wait,
} from './helpers/correct-balance-app';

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

const BALANCE_CHANGED =
  'The balance changed before your correction was saved. Nothing was written. Check the new balance and save again.';
const ACCOUNT_CHANGED =
  'The account or its book changed before your correction was saved. Nothing was written. Check the account and save again.';
const UNAVAILABLE =
  'This account was closed or removed before your correction was saved. Nothing was written.';
const UNCHECKED = "Couldn't check if this was saved. Look at this account before you do it again.";
const EARLIER = 'An earlier correction was not saved.';
const ANY_REFUSAL = /Nothing was written|^An earlier correction/;

const IN_STUDIO = [...studio, inStudio, ...entryIn('in', 8000, '2026-12-01')];
const TO_USD: Statement = { sql: "UPDATE accounts SET currency = 'USD' WHERE id = 'chq'" };
const CLOSE: Statement = { sql: "UPDATE accounts SET is_closed = 1 WHERE id = 'chq'" };

const expectClosed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog', { name: NAME })).toBeNull();
  });

type App = Awaited<ReturnType<typeof openCorrectBalance>>;

/** Refused at the press itself, or after the Save Tracker kept it. */
const WHEN = [
  ['at the press', false],
  ['after it was kept', true],
] as const;

async function refusedBy(app: App, change: readonly Statement[], late: boolean, text = '70') {
  if (late) {
    app.refuse();
    await app.correct(text);
    await app.meanwhile([...change]);
    await app.mend();
    return;
  }
  await app.type(text);
  await app.meanwhile([...change]);
  await app.user.click(app.button());
  await app.settle();
}

describe.each(WHEN)('refused %s', (_when, late) => {
  it('says that the balance changed, shows the new one and saves the next press', async () => {
    const app = await openCorrectBalance();
    await refusedBy(app, entryIn('more', 500, '2026-12-02'), late);
    expect(await app.dialog().findByText(BALANCE_CHANGED)).toBeVisible();
    expect(app.dialog().getByText('$85.00 CAD')).toBeVisible();
    expect(app.counted()).toHaveValue('70');
    expect(await app.corrections()).toEqual([]);

    await app.user.click(app.button());
    await expectClosed();
    expect(await app.corrections()).toMatchObject([{ amount: 1500, direction: 'outflow' }]);
    expect(await screen.findByText('Balance corrected — $70.00 CAD')).toBeVisible();
  });

  it('says that the Book changed, keeps the count and writes the next press in Home', async () => {
    const app = await openCorrectBalance(IN_STUDIO);
    await refusedBy(app, [ARCHIVE_STUDIO], late);
    expect(await app.dialog().findByText(ACCOUNT_CHANGED)).toBeVisible();
    expect(app.counted()).toHaveValue('70');

    await app.user.click(app.button());
    await expectClosed();
    expect(await app.corrections()).toMatchObject([{ amount: 1000, book_id: 'home' }]);
  });

  it('empties the count when the Currency changed and saves the next press in the new one', async () => {
    const app = await openCorrectBalance([chequing()]);
    await refusedBy(app, [TO_USD], late);
    expect(await app.dialog().findByText(ACCOUNT_CHANGED)).toBeVisible();
    expect(app.counted()).toHaveValue('');
    expect(app.dialog().getByText(/0\.00 USD/)).toBeVisible();

    await app.correct('12');
    await expectClosed();
    expect(await app.corrections()).toMatchObject([
      { amount: 1200, direction: 'inflow', currency: 'USD' },
    ]);
  });

  it('closes and says that the Account was closed or removed', async () => {
    const app = await openCorrectBalance();
    await refusedBy(app, [CLOSE], late);
    expect(await screen.findAllByText(UNAVAILABLE)).toHaveLength(1);
    await expectClosed();
    expect(await app.corrections()).toEqual([]);
  });
});

it('clears an old sentence as soon as the form changes', async () => {
  const app = await openCorrectBalance();
  await refusedBy(app, entryIn('more', 500, '2026-12-02'), false);
  expect(await app.dialog().findByText(BALANCE_CHANGED)).toBeVisible();
  await app.type('71');
  expect(app.dialog().queryByText(BALANCE_CHANGED)).toBeNull();
});

it('closes and says that it could not be checked', async () => {
  const app = await openCorrectBalance();
  app.failNext(3, CORRECTION_CHECK);
  await app.correct('70');
  await threeTries();
  expect(await screen.findAllByText(UNCHECKED)).toHaveLength(1);
  await expectClosed();
  expect(await app.corrections()).toHaveLength(1);
});

describe('closed while it waited', () => {
  it.each([
    ['balance changed', entryIn('more', 500, '2026-12-02'), BALANCE_CHANGED, EIGHTY],
    ['Book changed', [ARCHIVE_STUDIO], ACCOUNT_CHANGED, IN_STUDIO],
    ['Account was closed', [CLOSE], UNAVAILABLE, EIGHTY],
  ])('is told once that it was refused: the %s', async (_name, change, text, seed) => {
    const app = await openCorrectBalance(seed);
    app.refuse();
    await app.correct('70');
    await app.close();
    await app.go('/accounts');
    await app.meanwhile([...change]);
    await app.mend();
    const said = await screen.findAllByText(ANY_REFUSAL);
    expect(said.map(({ textContent }) => textContent)).toEqual([text]);
    expect(said[0]?.closest('li')).toHaveTextContent('Chequing');
    await wait(30_000);
    expect(screen.queryByText(ANY_REFUSAL)).toBeNull();
  });

  it('is quiet when it was saved after all', async () => {
    const app = await openCorrectBalance();
    app.refuse();
    await app.correct('70');
    await app.close();
    await app.mend();
    await waitFor(async () => {
      expect(await app.corrections()).toHaveLength(1);
    });
    expect(screen.queryByText(/^Balance corrected/)).toBeNull();
  });

  it('is told apart when the person was told before that it could not be checked', async () => {
    const app = await openCorrectBalance();
    app.refuse();
    await app.correct('70');
    await app.meanwhile(entryIn('more', 500, '2026-12-02'));
    app.failNext(3, CORRECTION_CHECK);
    await app.mend();
    await threeTries();
    expect(await screen.findAllByText(UNCHECKED)).toHaveLength(1);
    await expectClosed();
    await wait(30_000);
    const said = await screen.findAllByText(ANY_REFUSAL);
    expect(said.map(({ textContent }) => textContent)).toEqual([EARLIER]);
    expect(said[0]?.closest('li')).toHaveTextContent('Chequing');
  });
});
