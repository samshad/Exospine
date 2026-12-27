/** What the person sees of a refused Loan edit, and a check that answers late. */
import { fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import {
  CHANGED,
  EARLIER,
  EDIT_CHECK,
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
const COUNT = 'Number of payments';
const LEFT = [25000, 25000, 25000, 25000];

type App = Awaited<ReturnType<typeof openLoanEdit>>;

/** Waits until exactly these toasts were said. */
const says = (app: App, texts: readonly string[]) =>
  waitFor(
    () => {
      expect(app.said()).toEqual(texts);
    },
    { timeout: 4000 },
  );

/** Saved while storage refuses, then the editor is closed. */
async function keep(app: App) {
  app.refuse();
  await app.save();
  await app.close();
}

describe('a refusal shows at its field too, beside exactly one toast', () => {
  it('row 20: the count', async () => {
    const app = await openLoanEdit(installmentLoanSeed());
    await app.type(COUNT, '1');
    await app.meanwhile(paid());
    await app.save();
    expect(
      await app.editor().findByText('Enter more than the 1 payment already made.'),
    ).toBeVisible();
    expect(app.said()).toEqual([CHANGED('Car loan')]);
  });

  it('row 21: the amount, which was not touched', async () => {
    const app = await openLoanEdit(installmentLoanSeed());
    await app.type(NAME, 'Auto');
    await app.meanwhile(paid(120000));
    await app.save();
    expect(
      await app.editor().findByText(/Enter at least what was already paid or forgiven/),
    ).toBeVisible();
    expect(app.said()).toEqual([CHANGED('Auto')]);
    expect(await app.loan()).toMatchObject({ name: 'Car loan' });
  });
});

it('row 19: another first due date is refused once a payment came in', async () => {
  const app = await openLoanEdit(installmentLoanSeed());
  const group = within(app.editor().getByRole('group', { name: 'First due date' }));
  fireEvent.change(group.getByLabelText('Pick a date'), { target: { value: '2026-12-20' } });
  await app.meanwhile(paid());
  await app.save();
  expect(app.said()).toEqual([CHANGED('Car loan')]);
  expect(await app.query("SELECT first_due_date FROM loans WHERE id = 'l1'")).toEqual([
    { first_due_date: '2026-12-05' },
  ]);
  expect(await app.waiting()).toEqual(LEFT);
});

it('row 14: "Use here" elsewhere writes nothing of a kept edit, and the next start is told', async () => {
  const app = await openLoanEdit(installmentLoanSeed());
  await app.type(COUNT, '3');
  await keep(app);
  app.stop();
  app.work();
  await app.settle();
  expect(await app.waiting()).toEqual(LEFT);
  expect(app.unsavedAtNextStart()).not.toBeNull();
});

it('is not planned again once UNCHECKED was said, though a payment alone held it back', async () => {
  const app = await openLoanEdit(installmentLoanSeed());
  await app.type(NAME, 'Auto');
  await keep(app);
  await app.meanwhile(paid());
  app.failNext(3, EDIT_CHECK);
  await app.mend();
  await says(app, [UNCHECKED('Auto')]);
  await app.finish();
  await app.settle();
  expect(app.said()).toEqual([UNCHECKED('Auto'), EARLIER('Auto')]);
  expect(await app.loan()).toMatchObject({ name: 'Car loan' });
});

it('says nothing after UNCHECKED when the edit landed and the Loan was deleted since', async () => {
  const app = await openLoanEdit(installmentLoanSeed());
  await app.type(NAME, 'Auto');
  await keep(app);
  app.failNext(3, EDIT_CHECK);
  await app.mend();
  await says(app, [UNCHECKED('Auto')]);
  expect(await app.loan()).toMatchObject({ name: 'Auto' });
  await app.meanwhile([
    { sql: "DELETE FROM entries WHERE loan_id = 'l1'" },
    { sql: "DELETE FROM loans WHERE id = 'l1'" },
  ]);
  await app.finish();
  await app.settle();
  expect(app.said()).toEqual([UNCHECKED('Auto')]);
  expect(await app.waiting()).toEqual([]);
});

describe('the first edit landed, its check still waits, and a second edit is saved', () => {
  it.each([
    ['a name, then a count', NAME, 'Auto', COUNT, '3', 'Auto'],
    ['a count, then a name', COUNT, '3', NAME, 'Auto', 'Car loan'],
  ])('%s', async (_, first, firstValue, second, secondValue, shown) => {
    const app = await openLoanEdit(installmentLoanSeed());
    await app.type(first, firstValue);
    await keep(app);
    app.failNext(3, EDIT_CHECK);
    await app.mend();
    await says(app, [UNCHECKED(shown)]);
    await app.reopen(shown);
    await app.type(second, secondValue);
    await app.save();
    await app.closed();
    await app.finish();
    await app.settle();
    expect(await app.loan()).toMatchObject({ name: 'Auto' });
    expect(await app.waiting()).toHaveLength(3);
    expect(app.said()).toEqual([UNCHECKED(shown), SAVED]);
  });
});
