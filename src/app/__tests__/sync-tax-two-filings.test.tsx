// @vitest-environment jsdom
/** Plan §11 B9: two filings of one period that come from a real merge of two Devices. */
import { entrySeed } from '@/db/testing';
import { type EntryId, filedFiguresText, type TaxFiling } from '@/domain';
import { cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apart, holdings, uploaded } from '../../db/__tests__/helpers/sync-data';
import { createWorld, type Device } from '../../db/__tests__/helpers/sync-devices';
import { cleanUp, setUp } from './helpers/filed-figures-screen';
import { ONBOARDING_DONE, renderApp } from './helpers/render-app';
import { BUSINESS_SEED, sale, TAX_ON } from './helpers/tax-entry-seed';
import { PAGE } from './helpers/tax-filing-screen';
import { settled } from './helpers/tax-payment-seed';
import {
  alone,
  button,
  filingButtons,
  marked,
  newer,
  NEWER,
  offered,
  older,
  OLDER,
  stored,
  tileName,
} from './helpers/tax-two-filings';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));
vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const world = createWorld();
beforeEach(setUp);
afterEach(() => {
  cleanUp();
  world.end();
});

const DATE_A = 'Filed on Oct 10, 2026';
const DATE_B = 'Filed on Oct 20, 2026';
const row = (id: string, over: Partial<TaxFiling>) => {
  const { filedOn, figures } = stored(id, over);
  return { id, filed_on: filedOn, filed_figures: filedFiguresText(figures) };
};
const A = row('on-a', OLDER);
const B = row('on-b', NEWER);

/** Part payments: A pays $50.00 of the $120.00 owed, B receives $40.00 of the $70.00 due. */
const PAY_A = settled(5000, { id: 'pay-a' as EntryId }, 'on-a');
const PAY_B = settled(-4000, { id: 'pay-b' as EntryId }, 'on-b');
const PAID = [
  { id: 'pay-a', amount: 5000, direction: 'outflow', tax_filing_id: 'on-a' },
  { id: 'pay-b', amount: 4000, direction: 'inflow', tax_filing_id: 'on-b' },
];

/** The Device's table and its own file in Drive both hold both payments, each on its filing. */
async function holdsPayments(device: Device) {
  expect(
    await device.query(
      `SELECT id, amount, direction, tax_filing_id FROM entries
       WHERE kind = 'tax-settlement' ORDER BY id`,
    ),
  ).toEqual(PAID);
  const file = (await uploaded(world.drive, device)).entries
    .filter((each) => each.kind === 'tax-settlement')
    .map(({ id, amount, direction, tax_filing_id }) => ({ id, amount, direction, tax_filing_id }));
  expect(file.sort((x, y) => String(x.id).localeCompare(String(y.id)))).toEqual(PAID);
}

/** The Device's table and its own file in Drive both hold exactly `rows`. */
async function holds(device: Device, rows: readonly ReturnType<typeof row>[]) {
  expect(
    await device.query('SELECT id, filed_on, filed_figures FROM tax_filings ORDER BY id'),
  ).toEqual(rows);
  const file = (await uploaded(world.drive, device)).tax_filings;
  expect(file.map((each) => each.id).sort()).toEqual(rows.map((each) => each.id));
  for (const each of rows) {
    expect(JSON.stringify(file.find((found) => found.id === each.id))).toContain(each.filed_on);
  }
}

/** Each Device marks Q3 while the other cannot be reached; then they merge. */
async function filedOnBoth() {
  const a = await world.device({
    seed: [TAX_ON, ...BUSINESS_SEED, ...entrySeed([sale('Sale')]), ...ONBOARDING_DONE],
  });
  const b = await world.device();
  await b.save('preference:onboarding', ONBOARDING_DONE);
  await world.settle();
  await apart([a, b], async () => {
    await a.save('tax-filing:on-a', [older('on-a'), ...entrySeed([PAY_A])]);
    await b.save('tax-filing:on-b', [newer('on-b'), ...entrySeed([PAY_B])]);
  });
  await world.settle();
  return { a, b };
}

/** The app on the Tax page over one Device's stored data. */
async function screenOf(device: Device) {
  cleanup();
  await device.restart({ connect: false });
  renderApp({
    path: PAGE,
    start: () => Promise.resolve({ kind: 'ready', database: device.database }),
  });
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

async function bothListed(device: Device) {
  const user = await screenOf(device);
  expect(await offered(user, marked('Record payment', DATE_A))).toBe('70.00');
  expect(await offered(user, marked('Record refund', DATE_B))).toBe('30.00');
  await button(marked('Edit Filing', DATE_A));
  await button(marked('Edit Filing', DATE_B));
  await button(marked('Unmark', DATE_A));
  await button(marked('Unmark', DATE_B));
  expect(await filingButtons()).toHaveLength(6);
  await tileName(/, Filed$/);
  return user;
}

/** Presses one filing's Unmark on the Device's screen and lets both Devices sync. */
async function unmarkOn(device: Device, name: string | RegExp) {
  const user = await screenOf(device);
  const count = async () => (await device.query('SELECT id FROM tax_filings')).length;
  const before = await count();
  // Not by the toast: an earlier unmark's can still be up.
  await user.click(await button(name));
  await waitFor(async () => {
    expect(await count()).toBe(before - 1);
  });
  await device.quiet();
  cleanup();
  await world.settle();
}

async function bothHold(a: Device, b: Device, rows: readonly ReturnType<typeof row>[]) {
  await holds(a, rows);
  await holds(b, rows);
  await holdsPayments(a);
  await holdsPayments(b);
  expect(await holdings(a)).toEqual(await holdings(b));
}

describe('two filings from a merge of two Devices (§11 B9)', () => {
  it('lists both on both Devices, each with its own amounts', async () => {
    const { a, b } = await filedOnBoth();
    await bothHold(a, b, [A, B]);
    await bothListed(a);
    await bothListed(b);
  });

  it('removes only the pressed filing, on both Devices and in Drive', async () => {
    const { a, b } = await filedOnBoth();
    await unmarkOn(b, marked('Unmark', DATE_B));
    await bothHold(a, b, [A]);

    const onA = await screenOf(a);
    await waitFor(async () => {
      expect(await filingButtons()).toEqual([
        alone('Record payment'),
        alone('Edit Filing'),
        alone('Unmark'),
      ]);
    });
    expect(await offered(onA, alone('Record payment'))).toBe('70.00');
    await tileName(/, Filed$/);
  });

  it('is not filed once each Device has unmarked one, and none comes back', async () => {
    const { a, b } = await filedOnBoth();
    await unmarkOn(b, marked('Unmark', DATE_A));
    await bothHold(a, b, [B]);
    await unmarkOn(a, alone('Unmark'));
    await bothHold(a, b, []);

    await a.restart();
    await b.restart();
    await world.settle();
    await bothHold(a, b, []);
    await screenOf(b);
    await button('Mark Q3 2026 as Filed');
    expect(await filingButtons()).toEqual([]);
    await tileName(/^(?!.*Filed$)/);
  });
});
