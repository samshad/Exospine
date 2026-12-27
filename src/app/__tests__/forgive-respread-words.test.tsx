/** What Forgive and Respread say when they did not go through, at the press and late. */
import type { Statement } from '@/db';
import { WAITING_OF_LOAN } from '@/db/repositories/loan-statements';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BOTH, GONE, LEFT_CHANGED, openLoan, SETTLED } from './helpers/forgive-respread-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const EVEN: Statement[] = [
  {
    sql: `UPDATE entries SET amount = 25000, updated_at = updated_at + 1
      WHERE loan_id = 'l1' AND status = 'scheduled'`,
  },
];

const LATE = [
  [
    'Forgive remaining',
    'another amount is left',
    LEFT_CHANGED,
    'Nothing was forgiven. What is left on this loan has changed.',
  ],
  ['Forgive remaining', 'deleted', GONE, 'Nothing was forgiven. This loan was deleted.'],
  ['Forgive remaining', 'settled', SETTLED, 'Nothing was forgiven. This loan is already settled.'],
  ['Respread', 'deleted', GONE, 'Installments not respread. This loan was deleted.'],
  ['Respread', 'settled', SETTLED, 'Installments not respread. This loan is already settled.'],
  [
    'Respread',
    'even already',
    EVEN,
    'The installments are already spread evenly. Nothing was changed.',
  ],
] as const;

describe('at the press', () => {
  it.each(LATE)('%s of a Loan that is %s says so', async (which, _, change, words) => {
    const app = await openLoan(which);
    await app.meanwhile([...change]);
    await app.press();
    const open = which === 'Forgive remaining' && change === SETTLED;
    expect(await screen.findAllByText(open ? 'This loan is already settled.' : words)).toHaveLength(
      1,
    );
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
});

describe('kept, and refused when it is tried again', () => {
  it.each(LATE)('%s of a Loan that is %s says so once', async (which, _, change, words) => {
    const app = await openLoan(which);
    app.refuse();
    await app.press();
    await app.meanwhile([...change]);
    expect(screen.queryByText(words)).toBeNull();
    await app.mend();
    expect(await screen.findAllByText(words)).toHaveLength(1);
    await app.retry();
    expect(screen.getAllByText(words)).toHaveLength(1);
  });

  it.each(['Forgive remaining', 'Respread'] as const)(
    '%s says so when the page was left',
    async (which) => {
      const app = await openLoan(which);
      app.refuse();
      await app.press();
      await app.meanwhile([...SETTLED]);
      if (which === 'Forgive remaining')
        await app.user.click(screen.getByRole('button', { name: 'Cancel' }));
      await app.go('/accounts');
      await app.mend();
      expect(
        await screen.findAllByText(/^(Nothing was|Installments not) .*settled\.$/),
      ).toHaveLength(1);
    },
  );
});

it.each(['at the press', 'late'])(
  'a Forgive counted in a Category that is gone says so %s',
  async (when) => {
    const words = 'Nothing was forgiven. The category you chose was merged or deleted.';
    const noCategories = [{ sql: 'DELETE FROM categories' }];
    const app = await openLoan('Forgive remaining');
    await app.user.click(screen.getByRole('radio', { name: /^Count as/ }));
    await app.user.click(screen.getByRole('button', { name: /^(Salary|Transport)$/ }));
    if (when === 'late') {
      app.refuse();
      await app.press();
      await app.meanwhile(noCategories);
      expect(screen.queryByText(words)).toBeNull();
      await app.mend();
    } else {
      await app.meanwhile(noCategories);
      await app.press();
    }
    expect(await screen.findAllByText(words)).toHaveLength(1);
  },
);

it('a kept Forgive says so once when only its dialog was closed', async () => {
  const app = await openLoan('Forgive remaining');
  app.refuse();
  await app.press();
  await app.meanwhile([...LEFT_CHANGED]);
  await app.user.click(screen.getByRole('button', { name: 'Cancel' }));
  await app.mend();
  expect(
    await screen.findAllByText('Nothing was forgiven. What is left on this loan has changed.'),
  ).toHaveLength(1);
});

describe.each(BOTH)('%s that failed for sure', (which) => {
  const FAILED = "Couldn't record it. Nothing was changed.";
  const RENAMED = { sql: "UPDATE loans SET updated_at = updated_at + 1 WHERE id = 'l1'" };

  it('says so at the press when the Loan changes before each of its five plans', async () => {
    const app = await openLoan(which);
    app.changeBefore(RENAMED);
    await app.press();
    expect(await screen.findAllByText(FAILED)).toHaveLength(1);
  });

  it('says so once when that happens late', async () => {
    const app = await openLoan(which);
    app.refuse();
    await app.press();
    app.changeBefore(RENAMED);
    expect(screen.queryByText(FAILED)).toBeNull();
    await app.retry();
    expect(await screen.findAllByText(FAILED)).toHaveLength(1);
  });

  it('says so when the Loan cannot be read at the press', async () => {
    const app = await openLoan(which);
    app.failNext(1, WAITING_OF_LOAN);
    await app.press();
    expect(await screen.findAllByText(FAILED)).toHaveLength(1);
  });
});

it.each(['Forgive remaining', 'Respread'] as const)('%s written late is quiet', async (which) => {
  const app = await openLoan(which);
  app.refuse();
  await app.press();
  await app.mend();
  expect(app.unsaved()).toBe(0);
  expect(screen.queryByText(/^(Nothing was|Installments|Forgave|Couldn't)/)).toBeNull();
});
