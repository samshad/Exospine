/** #700: a start entry put back after the Loan's amount changed leaves the Loan editable. */
import { fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type App,
  deleteInEntries,
  expectOpenAtJanuary,
  openForm,
  restoreFromBin,
} from './helpers/loan-start-gone';
import {
  backAfterNewAmount,
  borrowMore,
  newAmount,
  type Way,
  withoutStart,
  written,
} from './helpers/loan-start-gone-own-row';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
// The person presses Undo in time; a slow test machine must not decide that.
vi.mock('@/shared/lib/undo-window', () => ({ UNDO_WINDOW_MS: 120_000 }));
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-05-15T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

type Form = Awaited<ReturnType<typeof openForm>>;

interface Save {
  readonly what: string;
  readonly change: (form: Form) => Promise<void> | void;
  readonly expected: readonly [cents: number, on: string, name: string];
}

const NEW_AMOUNT: Save = {
  what: 'a new amount',
  change: (form) => form.type('Loan amount', '1400'),
  expected: [140000, '2026-01-10', 'Car loan'],
};

const SAVES: readonly Save[] = [
  NEW_AMOUNT,
  {
    what: 'the amount stored on the Loan',
    change: (form) => form.type('Loan amount', '1300'),
    expected: [130000, '2026-01-10', 'Car loan'],
  },
  {
    what: 'only a new Start date',
    change: (form) => {
      fireEvent.change(form.dateInput(), { target: { value: '2026-01-15' } });
    },
    expected: [115000, '2026-01-15', 'Car loan'],
  },
  {
    what: 'only a new name',
    change: (form) => form.type('Loan name', 'Auto'),
    expected: [115000, '2026-01-10', 'Auto'],
  },
];

/** The form is open at January, and this save writes the row and the Loan together. */
async function openThenSave(app: App, { change, expected }: Save) {
  const form = await openForm(app);
  expectOpenAtJanuary(form);
  await change(form);
  await form.save();
  const [cents, on, name] = expected;
  expect(await written(app)).toEqual({ principal: cents, name, rows: [[name, cents, on]] });
}

describe('after Restore in Recently Deleted', () => {
  it.each(SAVES)(
    'the form is open at January and saves $what on both',
    async (save) => {
      await openThenSave(await backAfterNewAmount('Restore'), save);
    },
    60_000,
  );
});

describe.each<Way>(['Restore all', 'Undo'])('after %s', (way) => {
  it('the form is open at January and saves a new amount on both', async () => {
    await openThenSave(await backAfterNewAmount(way), NEW_AMOUNT);
  }, 60_000);
});

async function borrowedWhileGone() {
  const app = await withoutStart();
  await newAmount(app);
  await borrowMore(app, '200');
  return app;
}

describe('200.00 borrowed while the start entry is deleted', () => {
  it('locks the form at the later entry', async () => {
    const form = await openForm(await borrowedWhileGone());
    expect(form.locked()).toHaveTextContent('200.00');
    expect(form.amountInput()).toBeNull();
    expect(form.startDate()).toHaveTextContent('May 15, 2026');
    expect(form.dateInput()).toBeDisabled();
    expect(form.reasons()).toHaveLength(2);
  }, 60_000);

  it('opens at January again once that entry is deleted and the first restored', async () => {
    const app = await borrowedWhileGone();
    const [more] = await app.query<{ id: string }>(
      `SELECT id FROM entries WHERE kind = 'loan-principal'`,
    );
    await deleteInEntries(app, more?.id ?? '');
    await restoreFromBin(app, '1,150.00');
    expectOpenAtJanuary(await openForm(app));
  }, 90_000);
});
