/** Pay now or Skip on a row whose editor's save is kept: it writes nothing and says why (#700). */
import { holdEntries } from '@/components/domain/held-entries';
import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import { KEPT_LINE, openKeptApp } from './helpers/kept-app';
import { button, type KeptApp, press, queryEditor, typeAmount } from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';

let opened: KeptApp | undefined;
let land: () => void = () => undefined;
beforeEach(startClock);
afterEach(() => {
  land();
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
const waiting = (id: string, title: string, over: Parameters<typeof testEntry>[0] = {}) =>
  testEntry({
    id: id as EntryId,
    title,
    amount: 900 as MinorUnits,
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: day('2026-12-10'),
    dueOn: day('2026-12-10'),
    ...over,
  });
const RENT = entrySeed([waiting('a', 'Rent')]);
/** Monthly, so it is on the Subscriptions page too. */
const PHONE = entrySeed([
  waiting('a', 'Phone', {
    scheduleKind: 'repeating',
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: 's1',
    seriesOn: day('2026-12-10'),
  }),
]);

/** Holds Rent as an editor does while its save is on its way, until the test ends. */
function holdRent() {
  const save = new Promise<void>((done) => {
    land = done;
  });
  void holdEntries([waiting('a', 'Rent')], save);
}

async function open(path: string, seed = RENT) {
  const app = await openKeptApp(path, seed);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  return app;
}

async function openRow(app: KeptApp, id: string) {
  await app.go(`/entries/${id}`);
  await within(await screen.findByRole('dialog', { name: 'Edit entry' })).findByLabelText('Amount');
  await app.settle();
}

/** Saves 10.00 on the Entry `id` in its editor. */
async function save(app: KeptApp, id: string) {
  await openRow(app, id);
  await typeAmount(app, '10');
  await press(app);
}

/** The editor's save is kept, and the person has left the editor for the page at `path`. */
async function keep(app: KeptApp, path = '/entries/scheduled') {
  app.refuse();
  await save(app, 'a');
  await app.user.click(button('Cancel'));
  await app.settle();
  expect(queryEditor()).toBeNull();
  await app.go(path);
  await app.settle();
}

/** The `name` button of the first row titled `title`. */
async function inRow(title: RegExp, name: string) {
  const row = (await screen.findAllByRole('button', { name: title }))[0]?.closest('li');
  if (!row) throw new Error('no row');
  return within(row).getByRole('button', { name });
}

async function tap(app: KeptApp, title: RegExp, name = 'Pay now') {
  await app.user.click(await inRow(title, name));
  await app.settle();
}

/** How often the line stands in a message (the save banner says the same words). */
const messages = () =>
  screen.queryAllByText(KEPT_LINE).filter((line) => line.closest('[data-sonner-toast]') !== null)
    .length;

const stored = (app: KeptApp, where = '1', order = 'id') =>
  app.query(`SELECT id, amount, status, occurred_on FROM entries WHERE ${where} ORDER BY ${order}`);

const SAVED_ONLY = [{ id: 'a', amount: 1000, status: 'scheduled', occurred_on: '2026-12-10' }];

describe('A press on a row whose save is kept', () => {
  it.each([
    ['Pay now on an Entry in Scheduled', '/entries/scheduled', RENT, /Rent/, 'Pay now'],
    ['Skip on an Entry in Scheduled', '/entries/scheduled', RENT, /Rent/, 'Skip'],
    ["Pay now on Overview's due strip", '/overview', RENT, /Rent/, 'Pay now'],
    ['Pay in Subscriptions', '/entries/subscriptions', PHONE, /Phone/, 'Pay'],
  ])('%s says that it waits and writes nothing', async (_name, path, seed, title, action) => {
    const app = await open(path, seed);
    await keep(app, path);
    expect(messages()).toBe(0);

    await tap(app, title, action);
    expect(messages()).toBe(1);
    await tap(app, title, action);
    expect(messages()).toBe(1);

    await app.mend();
    await app.retry();
    expect(app.unsaved()).toBe(0);
    expect(await stored(app)).toEqual(SAVED_ONLY);
  });

  it('Pay now on an Installment says that it waits and writes nothing', async () => {
    const app = await open('/entries/scheduled', installmentLoanSeed());
    // A waiting Installment has no Save: what its editor writes is Mark paid.
    await openRow(app, 'i2');
    app.refuse();
    await press(app, 'Mark paid');
    await app.user.click(button('Close'));
    await app.settle();
    await app.go('/entries/scheduled');
    await app.settle();

    await tap(app, /Car loan/);
    expect(messages()).toBe(1);

    await app.mend();
    await app.retry();
    expect(app.unsaved()).toBe(0);
    // The editor's payment is a row of its own, in place of `i2`; nothing else is paid.
    const paid: unknown = expect.any(String);
    expect(await stored(app, "id <> 'i1'", 'occurred_on')).toEqual(
      [
        [paid, 'posted', '2026-12-05'],
        ['i3', 'scheduled', '2027-01-05'],
        ['i4', 'scheduled', '2027-02-05'],
        ['i5', 'scheduled', '2027-03-05'],
      ].map(([id, status, occurred_on]) => ({ id, amount: 25000, status, occurred_on })),
    );
  });

  it('gives the count of the press, on a page that stayed open', async () => {
    const app = await open('/entries/scheduled');
    holdRent();
    const pay = await inRow(/Rent/, 'Pay now');
    app.refuse();
    for (const [name, line] of [
      ['one', '1 change not saved. Retrying…'],
      ['two', '2 changes not saved. Retrying…'],
    ] as const) {
      await app.write(name, { sql: 'DELETE FROM entries WHERE 0' });
      await app.user.click(pay);
      await app.settle();
      const said = [...document.querySelectorAll('[data-sonner-toast]')].map(
        (one) => one.textContent,
      );
      expect(said.filter((text) => text.includes('not saved.'))).toEqual([line]);
    }
  });

  it('pays once after the save has landed', async () => {
    const app = await open('/entries/scheduled');
    await keep(app);
    await app.mend();
    await app.retry();

    await tap(app, /Rent/);
    expect(messages()).toBe(0);
    expect(await stored(app)).toEqual([
      { id: 'a', amount: 1000, status: 'posted', occurred_on: '2026-12-12' },
    ]);
  });
});

describe('A press that stays quiet', () => {
  it('two quick taps on a row that nothing holds pay once', async () => {
    const app = await open('/entries/scheduled');
    const release = app.hold();
    const pay = await inRow(/Rent/, 'Pay now');
    await app.user.click(pay);
    await app.user.click(pay);
    await app.settle();
    expect(screen.queryByText(KEPT_LINE)).toBeNull();
    release();

    await waitFor(() => {
      expect(screen.getAllByText('Marked paid.')).toHaveLength(1);
    });
    expect(await stored(app)).toEqual([
      { id: 'a', amount: 900, status: 'posted', occurred_on: '2026-12-12' },
    ]);
  });

  it("an editor's save on its way for the first time is not said to be unsaved", async () => {
    const app = await open('/entries/scheduled');
    // Held as an editor holds it: its own dialog cannot be left while the first try is on its way.
    holdRent();

    await tap(app, /Rent/);
    expect(screen.queryByText(KEPT_LINE)).toBeNull();
    expect(await stored(app)).toMatchObject([{ status: 'scheduled' }]);
  });
});
