/** M5.5 build plan §6: Mark paid with Attachments, called wrongly, beside the same call done right. */
import { type EntryId, loanStepOf, RESOLUTION_FIELDS, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import { createLoanStatements } from '../repositories/loan-writes-repository';
import { listWaitingEntries } from '../repositories/schedule-queries';
import { testLoan } from '../testing/loan-fixture';
import { openSaves, type Saves } from './helpers/attachment-saves';
import { links, money } from './helpers/attachment-saves-rows';
import { BILL, linked, planOf, seedBill, WAITING } from './helpers/attachment-saves-s3';
import { createWorld } from './helpers/sync-devices';
import { date, INSTALLMENTS } from './loan-action-setup';
import { day } from './schedule-fixtures';

const world = createWorld();
afterEach(() => {
  world.end();
});

const loan = createLoanStatements(
  testLoan(INSTALLMENTS),
  date('2026-12-01'),
  (() => {
    let n = 0;
    return () => `s${String((n += 1))}` as EntryId;
  })(),
  utcMillis(1),
);

const waitingInstallments = async (app: Saves) =>
  (
    await listWaitingEntries(app.device.database.client, {
      scope: { kind: 'all' },
      dueBy: null,
      kinds: null,
      accountId: null,
    })
  ).filter((row) => row.loanId !== null);

/** Mark paid of the bill together with the first Installment, and the photo given or not. */
async function withInstallment() {
  const app = await openSaves(world, { seed: [seedBill, ...loan] });
  const receipt = await app.upload('a.png');
  const [installment] = await waitingInstallments(app);
  if (!installment) throw new Error('no Installment');
  const step = loanStepOf(installment, day('2027-01-20'), null);
  if (!step) throw new Error('no loan step');
  const press = (photo: boolean) =>
    app.press(({ resolve }) =>
      resolve.mutateAsync({
        plans: [planOf([BILL])],
        fields: RESOLUTION_FIELDS,
        ...(photo && {
          attachments: { add: [receipt], remove: [], entryId: 'e1' as EntryId },
        }),
        loans: {
          steps: [step],
          today: day('2027-01-20'),
          scope: { kind: 'all' },
          dueBy: day('2027-01-20'),
          originalDay: false,
          eligible: () => true,
        },
      }),
    );
  return { app, receipt, press, id: installment.id };
}

/** Nothing was written, and the photo still goes with a press that is right. */
async function expectRefused(app: Saves, receipt: string, press: () => Promise<unknown>) {
  const before = await money(app.device);
  const writes = app.device.disk.writes();

  expect(await press()).toBeInstanceOf(Error);

  expect(app.device.disk.writes()).toBe(writes);
  expect(await money(app.device)).toEqual(before);
  expect(before).toContain(WAITING);
  expect(await links(app.device)).toEqual(linked());
  expect(app.stateOf(receipt)).toBe('done');

  expect(await app.resolve(planOf([BILL]), 'e1', { add: [receipt] })).toBeNull();
  expect(await links(app.device)).toEqual(linked('e1 a.png'));
}

describe('a call that must throw', () => {
  it('with an Installment of a Loan: an error, nothing written, the photo still on the form', async () => {
    const { app, receipt, press } = await withInstallment();

    await expectRefused(app, receipt, () => press(true));
  });

  it('the same call without `attachments` works and pays one Installment of 250.00', async () => {
    const { app, press, id } = await withInstallment();

    expect(await press(false)).toBeNull();

    // The 250.00 that was due 10 Jan 2027 is paid; the other three still wait.
    expect((await waitingInstallments(app)).map((row) => row.id)).not.toContain(id);
    expect(await waitingInstallments(app)).toHaveLength(3);
    const paid = (await money(app.device)).filter((line) => line.includes(' posted 25000 '));
    expect(paid).toEqual([`${id}_p posted 25000 inflow  2027-01-20 -`]);
    expect(await links(app.device)).toEqual(linked());
  });

  it('for a row that is not in the plan: an error, nothing written, the photo still on the form', async () => {
    const app = await openSaves(world, { seed: [seedBill] });
    const receipt = await app.upload('a.png');

    await expectRefused(app, receipt, () =>
      app.resolve(planOf([BILL]), 'other', { add: [receipt] }),
    );
  });
});
