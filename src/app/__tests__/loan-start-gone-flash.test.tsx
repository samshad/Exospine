/** A Loan's own save must not show the start-gone lock, not even for one render (#700). */
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  carLoan,
  openForm,
  openStored,
  principals,
  START_GONE_TEXT,
} from './helpers/loan-start-gone';
import { holdAfterWrite, type Order, recordLock } from './helpers/loan-start-gone-flash';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-05-15T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const ORDERS = [
  { when: 'the Loan reads are answered first', order: 'loan first' },
  { when: 'the Loan reads are answered last', order: 'loan last' },
] as const satisfies readonly { when: string; order: Order }[];

const LOANS = [
  {
    loan: 'a Loan with only its start entry',
    seed: [...carLoan(), { sql: `DELETE FROM entries WHERE id IN ('more', 'paid')`, params: [] }],
    later: [],
  },
  {
    loan: 'a Loan with a later "Borrow more" entry',
    seed: carLoan(),
    later: [['more', 20000, '2026-03-01']],
  },
];

describe.each(LOANS)('a new amount saved on $loan', ({ seed, later }) => {
  it.each(ORDERS)(
    'never shows the lock when $when',
    async ({ order }) => {
      const gate = holdAfterWrite();
      const app = await openStored('/plan/loans/l1', seed, gate.tap);
      const form = await openForm(app);
      expect(form.locked()).toBeNull();
      await form.type('Loan amount', '1300');
      gate.arm();
      const lock = recordLock();
      await form.save();
      expect(gate.held()).toBeGreaterThan(0);
      await gate.drain(order, app.settle);
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Edit loan' })).toBeNull();
      });
      await app.settle();
      // Read before stopping: `disconnect` drops the records that are not delivered yet.
      const locked = lock.sawLock();
      lock.stop();

      expect(await principals(app)).toEqual({
        principal: 130000,
        rows: [['start', 130000, '2026-01-10'], ...later],
      });
      // Both reads were held after the write: they got the new amount.
      expect(gate.answered('loan')).toContainEqual(
        expect.objectContaining({ id: 'l1', principal: 130000 }),
      );
      expect(gate.answered('rows')).toContainEqual(
        expect.objectContaining({ id: 'start', amount: 130000 }),
      );
      // The Loan's sums were caught too, so the order holds them with the Loan.
      expect(gate.asked('kinds')).toBeGreaterThan(0);
      expect(gate.asked('due')).toBeGreaterThan(0);
      expect(lock.amounts()).toEqual([]);
      expect(locked).toBe(false);
    },
    60_000,
  );
});

describe('the start entry deleted elsewhere while a new amount is typed', () => {
  it.each(ORDERS)(
    'locks the amount when $when',
    async ({ order }) => {
      const gate = holdAfterWrite();
      const app = await openStored('/plan/loans/l1', carLoan(), gate.tap);
      const form = await openForm(app);
      await form.type('Loan amount', '900');
      gate.arm();
      const lock = recordLock();
      expect(lock.sawLock()).toBe(false);
      await app.elsewhere({ sql: `DELETE FROM entries WHERE id = 'start'` });
      expect(gate.held()).toBeGreaterThan(0);
      await gate.drain(order, app.settle);

      expect(await form.form.findByTestId('loan-amount-readonly')).toHaveTextContent('200.00');
      expect(form.amountInput()).toBeNull();
      expect(form.form.queryAllByText(START_GONE_TEXT).length).toBeGreaterThan(0);
      expect(gate.answered('rows')).toContainEqual(expect.objectContaining({ id: 'more' }));
      expect(gate.answered('rows')).not.toContainEqual(expect.objectContaining({ id: 'start' }));
      expect(gate.answered('loan')).toContainEqual(
        expect.objectContaining({ id: 'l1', principal: 115000 }),
      );
      expect(gate.asked('kinds')).toBeGreaterThan(0);
      expect(gate.asked('due')).toBeGreaterThan(0);
      expect(lock.sawLock()).toBe(true);
      expect(lock.amounts()).toEqual(['200.00']);
      lock.stop();
    },
    60_000,
  );
});
