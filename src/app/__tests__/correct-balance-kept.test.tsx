/** Correct balance: one write per press, also while an earlier one waits, and where it is written. */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ARCHIVE_STUDIO,
  CORRECTION_CHECK,
  EIGHTY,
  entryIn,
  inStudio,
  NAME,
  openCorrectBalance,
  SAVE,
  studio,
  threeTries,
  wait,
} from './helpers/correct-balance-app';
import { expectKept, KEPT_LINE } from './helpers/kept-app';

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

const expectClosed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog', { name: NAME })).toBeNull();
  });

describe('one write per press', () => {
  it('takes no second press while the first one waits, then stores the next count as its own', async () => {
    const app = await openCorrectBalance();
    app.refuse();
    await app.correct('70');
    await expectKept(NAME, SAVE);
    await app.type('60');
    const form = app.counted().closest('form');
    if (form === null) throw new Error('no form');
    fireEvent.submit(form);
    await app.settle();
    await app.mend();
    await expectClosed();
    expect(await app.corrections()).toMatchObject([{ amount: 1000, direction: 'outflow' }]);

    await app.open();
    await app.correct('60');
    await expectClosed();
    const stored = await app.corrections();
    expect(stored).toMatchObject([
      { amount: 1000, direction: 'outflow' },
      { amount: 1000, direction: 'outflow' },
    ]);
    expect(new Set(stored.map(({ id }) => id)).size).toBe(2);
  });

  it('stays off when this tab may save no more, and can be closed', async () => {
    const app = await openCorrectBalance();
    app.refuse();
    await app.correct('70');
    await expectKept(NAME, SAVE);
    app.stop();
    await app.settle();
    expect(app.button()).toBeDisabled();
    await app.close();
    await expectClosed();
    expect(await app.corrections()).toEqual([]);
  });
});

describe('while a change waits', () => {
  const STILL_SAVING =
    'A change is still being saved. You can correct the balance once it is saved.';

  it('is off at once, and says why after half a second', async () => {
    const app = await openCorrectBalance();
    const letGo = app.hold();
    await app.type('70');
    await app.user.click(app.button());
    expect(app.button()).toBeDisabled();
    expect(app.dialog().queryByText(STILL_SAVING)).toBeNull();
    await wait(600);
    expect(app.dialog().getByText(STILL_SAVING)).toBeVisible();
    letGo();
    await app.settle();
    await expectClosed();
    expect(await app.corrections()).toHaveLength(1);
  });

  it('is off for another change too, until that is saved', async () => {
    const app = await openCorrectBalance();
    await app.type('70');
    app.refuse();
    await app.retry();
    await expectKept(NAME, SAVE);
    await app.mend();
    await waitFor(() => {
      expect(app.button()).toBeEnabled();
    });
    expect(app.dialog().queryByText(KEPT_LINE)).toBeNull();
    await app.user.click(app.button());
    await expectClosed();
    expect(await app.corrections()).toMatchObject([{ amount: 1000 }]);
  });

  it('is on again in a new dialog once the waiting correction was refused', async () => {
    const app = await openCorrectBalance();
    app.refuse();
    await app.correct('70');
    await app.close();
    await app.open();
    await app.type('60');
    await expectKept(NAME, SAVE);
    await app.meanwhile(entryIn('more', 500, '2026-12-02'));
    await app.mend();
    await waitFor(() => {
      expect(app.button()).toBeEnabled();
    });
    expect(app.dialog().getByText('$85.00 CAD')).toBeVisible();
    await app.user.click(app.button());
    await expectClosed();
    expect(await app.corrections()).toMatchObject([{ amount: 2500, direction: 'outflow' }]);
  });
});

describe('where it is written', () => {
  it.each([
    ['archived', [...studio, ARCHIVE_STUDIO]],
    ['missing', []],
  ])('is in Home when the default Book is %s', async (_name, books) => {
    const app = await openCorrectBalance([
      ...books,
      inStudio,
      ...entryIn('in', 8000, '2026-12-01'),
    ]);
    await app.correct('70');
    await expectClosed();
    expect(await app.corrections()).toMatchObject([{ amount: 1000, book_id: 'home' }]);
  });

  it('is in the default Book while that is open', async () => {
    const app = await openCorrectBalance([
      ...studio,
      inStudio,
      ...entryIn('in', 8000, '2026-12-01'),
    ]);
    await app.correct('70');
    await expectClosed();
    expect(await app.corrections()).toMatchObject([{ amount: 1000, book_id: 'studio' }]);
  });
});

it('gives the stored balance, with an Entry that landed after the chosen date meanwhile', async () => {
  const app = await openCorrectBalance();
  fireEvent.change(app.dialog().getByLabelText('Pick a date'), { target: { value: '2026-12-05' } });
  await app.dialog().findByText('Balance on Dec 5, 2026');
  await app.type('70');
  await app.meanwhile(entryIn('later', 500, '2026-12-10'));
  await app.user.click(app.button());
  await expectClosed();
  expect(await screen.findByText('Balance corrected — $75.00 CAD')).toBeVisible();
});

it('gives no balance for an Account that is gone once it was saved', async () => {
  const app = await openCorrectBalance(EIGHTY);
  app.failNext(1, CORRECTION_CHECK);
  await app.correct('70');
  await app.meanwhile([{ sql: "DELETE FROM accounts WHERE id = 'chq'" }]);
  await threeTries();
  expect(
    await screen.findByText('Your correction was saved, but this account is no longer here.'),
  ).toBeInTheDocument();
  expect(screen.queryByText(/^Balance corrected/)).toBeNull();
});
