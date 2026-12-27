/** Save pressed in a Loan editor that is open on old data, and pressed again while a first edit waits. */
import { HOME_BOOK_ID } from '@/domain';
import { waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import {
  CHANGED,
  EDIT_CHECK,
  GONE,
  loanSet,
  openLoanEdit,
  paid,
  SAVED,
  UNCHECKED,
} from './helpers/loan-edit-app';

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

const NAME = 'Loan name';

describe('row 24: Save pressed on old data writes nothing, says it once and keeps what was typed', () => {
  it('row 16, the currency', async () => {
    const app = await openLoanEdit(installmentLoanSeed());
    await app.user.click(app.editor().getByRole('radio', { name: /EUR/ }));
    await app.meanwhile(paid());
    await app.save();
    expect(app.said()).toEqual([CHANGED('Car loan')]);
    expect(await app.loan()).toMatchObject({ currency: 'CAD' });
    expect(app.editor().getByRole('radio', { name: /EUR/ })).toBeChecked();
  });

  it('row 18, where the money went', async () => {
    const app = await openLoanEdit([
      ...installmentLoanSeed(),
      loanSet("start_mode = 'account', account_id = 'acc-bank'"),
    ]);
    await app.user.click(app.editor().getByRole('radio', { name: /Straight to a purchase/ }));
    await app.meanwhile(paid());
    await app.save();
    expect(app.said()).toEqual([CHANGED('Car loan')]);
    expect(await app.loan()).toMatchObject({ start_mode: 'account' });
  });

  it.each([
    ['row 20, the count', 'Number of payments', '1'],
    ['row 21, the amount', 'Loan amount', '200'],
  ])('%s', async (_, label, value) => {
    const app = await openLoanEdit(installmentLoanSeed());
    await app.type(label, value);
    await app.meanwhile(paid());
    await app.save();
    expect(app.said()).toEqual([CHANGED('Car loan')]);
    expect(await app.loan()).toMatchObject({ principal: 100000 });
    expect(app.editor().getByLabelText(label)).toHaveValue(value);
  });

  it('row 7, a Loan that is gone', async () => {
    const app = await openLoanEdit(installmentLoanSeed());
    await app.type(NAME, 'Auto');
    await app.meanwhile([
      { sql: "DELETE FROM entries WHERE loan_id = 'l1'" },
      { sql: "DELETE FROM loans WHERE id = 'l1'" },
    ]);
    await app.save();
    expect(app.said()).toEqual([GONE('Auto')]);
  });

  it('row 12, another write that lands just before', async () => {
    const app = await openLoanEdit(installmentLoanSeed());
    await app.type(NAME, 'Auto');
    app.changeBefore(loanSet("name = 'Van'"));
    await app.save();
    expect(app.said()).toEqual([CHANGED('Auto')]);
    expect(await app.loan()).toMatchObject({ name: 'Van' });
  });
});

it('row 5: a check that fails three times says UNCHECKED once and leaves the edit stored', async () => {
  const app = await openLoanEdit(installmentLoanSeed());
  await app.type(NAME, 'Auto');
  app.failNext(3, EDIT_CHECK);
  await app.save();
  await waitFor(
    () => {
      expect(app.said()).toEqual([UNCHECKED('Auto')]);
    },
    { timeout: 4000 },
  );
  expect(await app.loan()).toMatchObject({ name: 'Auto' });
});

it('rows 10, 11: only the edit pressed last is stored, and the first one says nothing', async () => {
  const app = await openLoanEdit(installmentLoanSeed());
  await app.type(NAME, 'Auto');
  app.refuse();
  await app.save();
  await app.type(NAME, 'Van');
  await app.save();
  await app.close();
  await app.reopen('Car loan');
  await app.type(NAME, 'Bus');
  app.work();
  await app.save();
  await app.closed();
  await app.retry();
  expect(await app.loan()).toMatchObject({ name: 'Bus' });
  expect(app.said()).toEqual([SAVED]);
  expect(app.unsaved()).toBe(0);
});

it('renames a Loan in an archived Book', async () => {
  const app = await openLoanEdit([
    ...installmentLoanSeed(),
    { sql: `UPDATE books SET is_archived = 1 WHERE id = '${HOME_BOOK_ID}'` },
  ]);
  await app.type(NAME, 'Auto');
  await app.save();
  await app.closed();
  expect(await app.loan()).toMatchObject({ name: 'Auto' });
  expect(app.said()).toEqual([SAVED]);
});
