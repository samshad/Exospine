import {
  accountStatement,
  entrySeed,
  testAccount,
  testEntry,
  testTransfer,
  testTransferHalf,
} from '@/db/testing';
import type { Statement } from '@/db';
import type { AccountId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { closed, editor, openSchedule, setDate, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
const upcoming = (over = {}) =>
  testEntry({
    id: 'w1' as EntryId,
    title: 'Rent',
    status: 'scheduled',
    occurredOn: day('2026-12-10'),
    dueOn: day('2026-12-10'),
    scheduleKind: 'upcoming',
    ...over,
  });
const repeating = (over = {}) =>
  upcoming({
    scheduleKind: 'repeating',
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: 's1',
    seriesOn: day('2026-12-10'),
    ...over,
  });

async function open(
  rowsToSeed: readonly ReturnType<typeof testEntry>[],
  path = '/entries/w1',
  extra: readonly Statement[] = [],
) {
  const app = openSchedule(path, [...extra, ...entrySeed(rowsToSeed)]);
  const dialog = await editor('Edit entry');
  return { ...app, dialog };
}
const press = (dialog: HTMLElement, name: string) => within(dialog).getByRole('button', { name });

describe('the resolution bar', () => {
  it('shows Waiting to be paid with Mark paid and Skip (story 33)', async () => {
    const { dialog } = await open([upcoming()]);
    expect(within(dialog).getByText('Waiting to be paid')).toBeVisible();
    expect(press(dialog, 'Mark paid')).toBeVisible();
    expect(press(dialog, 'Skip')).toBeVisible();
  });

  it('shows Waiting to be received with Receive and Skip for an inflow (story 33)', async () => {
    const { dialog } = await open([upcoming({ direction: 'inflow' })]);
    expect(within(dialog).getByText('Waiting to be received')).toBeVisible();
    expect(press(dialog, 'Receive')).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: 'Mark paid' })).toBeNull();
  });

  it('is not there for a posted entry (story 33)', async () => {
    const { dialog } = await open([upcoming({ status: 'posted', scheduleKind: 'none' })]);
    expect(within(dialog).queryByText('Waiting to be paid')).toBeNull();
  });

  it('is not there for an entry of a Closed Account (story 48)', async () => {
    const closedAccount = accountStatement(
      testAccount({ id: 'old' as AccountId, name: 'Old', isClosed: true }),
    );
    openSchedule('/entries/w1', [
      closedAccount,
      ...entrySeed([upcoming({ accountId: 'old' as AccountId })]),
    ]);
    const dialog = await editor('Edit entry');
    expect(within(dialog).queryByRole('button', { name: 'Mark paid' })).toBeNull();
  });

  it('marks paid: edits and payment in one write, then the toast (stories 37, 45)', async () => {
    const { user, dialog, rows } = await open([upcoming()]);
    const title = within(dialog).getByLabelText('Title (optional)');
    await user.clear(title);
    await user.type(title, 'Rent Dec');
    await user.click(press(dialog, 'Mark paid'));
    await closed('Edit entry');
    expect(await screen.findByText('Marked paid.')).toBeVisible();
    expect(await rows()).toMatchObject([
      { id: 'w1', title: 'Rent Dec', status: 'posted', occurred_on: '2026-12-10' },
    ]);
  });

  it('pays an overdue entry on the Date field value (story 34)', async () => {
    const { user, dialog, rows } = await open([upcoming()]);
    setDate(dialog, '2026-12-08');
    await user.click(press(dialog, 'Mark paid'));
    await closed('Edit entry');
    expect(await rows()).toMatchObject([
      { status: 'posted', occurred_on: '2026-12-08', due_on: '2026-12-10' },
    ]);
  });

  it('pays a future-dated entry on the day the editor opened, even after midnight (story 22)', async () => {
    const { user, dialog, rows } = await open([upcoming({ occurredOn: day('2026-12-12') })]);
    setDate(dialog, '2026-12-14');
    vi.setSystemTime(new Date('2026-12-13T15:00:00Z'));
    await user.click(press(dialog, 'Mark paid'));
    await closed('Edit entry');
    expect(await rows()).toMatchObject([{ status: 'posted', occurred_on: '2026-12-12' }]);
  });

  it('says Marked received. for an inflow and Skipped. for Skip (story 45)', async () => {
    const { user, dialog, rows } = await open([upcoming({ direction: 'inflow' })]);
    await user.click(press(dialog, 'Receive'));
    await closed('Edit entry');
    expect(await screen.findByText('Marked received.')).toBeVisible();
    expect(await rows()).toMatchObject([{ status: 'posted' }]);
  });

  it('Skip writes skipped and says Skipped. (story 45)', async () => {
    const { user, dialog, rows } = await open([upcoming()]);
    await user.click(press(dialog, 'Skip'));
    await closed('Edit entry');
    expect(await screen.findByText('Skipped.')).toBeVisible();
    expect(await rows()).toMatchObject([{ status: 'skipped' }]);
  });

  it('Skip keeps the due date even after the Date field was edited (story 41)', async () => {
    const { user, dialog, rows } = await open([upcoming()]);
    setDate(dialog, '2026-12-08');
    await user.click(press(dialog, 'Skip'));
    await closed('Edit entry');
    expect(await rows()).toMatchObject([
      { status: 'skipped', occurred_on: '2026-12-10', due_on: '2026-12-10' },
    ]);
  });

  it('shows the same errors as Save and writes nothing (story 38)', async () => {
    const { user, dialog, rows } = await open([upcoming()]);
    const amount = within(dialog).getByLabelText('Amount');
    await user.clear(amount);
    await user.click(press(dialog, 'Mark paid'));
    expect(await within(dialog).findByText('Enter an amount above zero')).toBeVisible();
    expect(await rows()).toMatchObject([{ status: 'scheduled', amount: 1200 }]);
    expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeVisible();
  });

  it('does not ask about later ones for an Upcoming one-off with a new amount (story 40)', async () => {
    const { user, dialog, rows } = await open([upcoming()]);
    const amount = within(dialog).getByLabelText('Amount');
    await user.clear(amount);
    await user.type(amount, '20');
    await user.click(press(dialog, 'Mark paid'));
    await closed('Edit entry');
    expect(screen.queryByRole('dialog', { name: /for later ones too/ })).toBeNull();
    expect(await rows()).toMatchObject([{ status: 'posted', amount: 2000 }]);
  });
});

describe('the amount question', () => {
  async function askAfterNewAmount() {
    const app = await open([repeating()]);
    const amount = within(app.dialog).getByLabelText('Amount');
    await app.user.clear(amount);
    await app.user.type(amount, '20');
    await app.user.click(press(app.dialog, 'Mark paid'));
    const ask = await screen.findByRole('dialog', { name: 'Use 20.00 for later ones too?' });
    return { ...app, ask };
  }

  it('asks for a Repeating entry and Only this one keeps the planned amount (story 44)', async () => {
    const { user, ask, rows } = await askAfterNewAmount();
    expect(screen.queryByRole('dialog', { name: 'Move which ones?' })).toBeNull();
    await user.click(within(ask).getByRole('button', { name: 'Only this one' }));
    await closed('Edit entry');
    expect(await rows()).toMatchObject([
      { id: 'w1', status: 'posted', amount: 2000 },
      { status: 'scheduled', amount: 1200, due_on: '2027-01-10' },
    ]);
  });

  it('Only this one gives the next one the planned tax and equivalent too (story 39)', async () => {
    const app = await open([
      repeating({ taxAmount: 57 as MinorUnits, equivalentAmount: 900 as MinorUnits }),
    ]);
    const amount = within(app.dialog).getByLabelText('Amount');
    await app.user.clear(amount);
    await app.user.type(amount, '20');
    await app.user.click(press(app.dialog, 'Mark paid'));
    const ask = await screen.findByRole('dialog', { name: 'Use 20.00 for later ones too?' });
    await app.user.click(within(ask).getByRole('button', { name: 'Only this one' }));
    await closed('Edit entry');
    const [paid, next] = await app.rows();
    expect(paid).toMatchObject({ status: 'posted', amount: 2000 });
    expect(paid?.tax_amount).toBe(57);
    expect(next).toMatchObject({ status: 'scheduled', amount: 1200, tax_amount: 57 });
    expect(next?.equivalent_amount).toBe(900);
  });

  it('keeps an edited Equivalent on the paid row only when the Amount is unchanged (story 39)', async () => {
    const usd = accountStatement(testAccount({ id: 'usd' as AccountId, currency: 'USD' as never }));
    const { user, rows, dialog } = await open(
      [
        repeating({
          accountId: 'usd' as AccountId,
          currency: 'USD' as never,
          equivalentAmount: 725 as MinorUnits,
          equivalentCurrency: 'CAD' as never,
        }),
      ],
      '/entries/w1',
      [usd],
    );
    const equivalent = await within(dialog).findByLabelText('Equivalent amount');
    await user.clear(equivalent);
    await user.type(equivalent, '8.50');
    await user.click(press(dialog, 'Mark paid'));
    await closed('Edit entry');
    expect(screen.queryByRole('dialog', { name: /for later ones too/ })).toBeNull();
    const [paid, next] = await rows();
    expect(paid).toMatchObject({ status: 'posted', amount: 1200, equivalent_amount: 850 });
    expect(next).toMatchObject({ status: 'scheduled', amount: 1200, equivalent_amount: 725 });
  });

  it('From now on gives the next one the new amount', async () => {
    const { user, ask, rows } = await askAfterNewAmount();
    await user.click(within(ask).getByRole('button', { name: 'From now on' }));
    await closed('Edit entry');
    expect(await rows()).toMatchObject([
      { status: 'posted', amount: 2000 },
      { status: 'scheduled', amount: 2000, due_on: '2027-01-10' },
    ]);
  });

  it('writes nothing when it is closed with Escape', async () => {
    const { user, rows } = await askAfterNewAmount();
    await user.keyboard('{Escape}');
    expect(await rows()).toMatchObject([{ status: 'scheduled', amount: 1200 }]);
    expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeVisible();
  });
});

describe('refusals and races', () => {
  it('refuses for an archived Category and writes nothing (story 46)', async () => {
    const app = openSchedule('/entries/w1', [
      ...entrySeed([upcoming()]),
      { sql: 'UPDATE categories SET is_archived = 1 WHERE id = ?', params: ['cat-groceries'] },
    ]);
    const dialog = await editor('Edit entry');
    await app.user.click(press(dialog, 'Mark paid'));
    expect(await screen.findByText("Couldn't pay. Its category is archived.")).toBeVisible();
    expect(await app.rows()).toMatchObject([{ status: 'scheduled' }]);
  });

  it('says Already paid. when it was paid elsewhere meanwhile (story 47)', async () => {
    const app = openSchedule('/entries/w1', entrySeed([upcoming()]));
    const dialog = await editor('Edit entry');
    await app.write("UPDATE entries SET status = 'posted' WHERE id = 'w1'");
    await app.user.click(press(dialog, 'Mark paid'));
    await closed('Edit entry');
    expect(await screen.findByText('Already paid.')).toBeVisible();
  });

  it('shows no Marked paid. when the entry was deleted meanwhile (open question from C-07)', async () => {
    const app = openSchedule('/entries/w1', entrySeed([upcoming()]));
    const dialog = await editor('Edit entry');
    await app.write("DELETE FROM entries WHERE id = 'w1'");
    await app.user.click(press(dialog, 'Mark paid'));
    await closed('Edit entry');
    expect(screen.queryByText('Marked paid.')).toBeNull();
    expect(await app.rows()).toEqual([]);
  });
});

describe('a waiting Transfer', () => {
  const halves = (over = {}) => [
    testTransferHalf({
      id: 't-out' as EntryId,
      accountId: 'default' as AccountId,
      title: 'Float',
      status: 'scheduled',
      occurredOn: day('2026-12-10'),
      dueOn: day('2026-12-10'),
      scheduleKind: 'upcoming',
      ...over,
    }),
  ];
  it('shows no bar when one half is on a Closed Account (story 48)', async () => {
    const old = accountStatement(
      testAccount({ id: 'old' as AccountId, name: 'Old', isClosed: true }),
    );
    const pair = [
      ...halves(),
      testTransferHalf({
        id: 't-in' as EntryId,
        accountId: 'old' as AccountId,
        direction: 'inflow',
        title: 'Float',
        status: 'scheduled',
        occurredOn: day('2026-12-10'),
        dueOn: day('2026-12-10'),
        scheduleKind: 'upcoming',
      }),
    ];
    openSchedule('/entries/t-out', [old, ...entrySeed(pair)]);
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByLabelText('Amount');
    expect(within(dialog).queryByRole('button', { name: 'Mark paid' })).toBeNull();
  });

  it('is marked paid on both halves', async () => {
    const chq = accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' }));
    const pair = [
      ...halves(),
      testTransferHalf({
        id: 't-in' as EntryId,
        accountId: 'chq' as AccountId,
        direction: 'inflow',
        title: 'Float',
        status: 'scheduled',
        occurredOn: day('2026-12-10'),
        dueOn: day('2026-12-10'),
        scheduleKind: 'upcoming',
      }),
    ];
    const app = openSchedule('/entries/t-out', [chq, ...entrySeed(pair)]);
    const dialog = await editor('Edit entry').catch(() => screen.findByRole('dialog'));
    await app.user.click(press(dialog, 'Mark paid'));
    await vi.waitFor(async () => {
      expect(await app.rows()).toMatchObject([{ status: 'posted' }, { status: 'posted' }]);
    });
  });

  it('pays both halves the new amount and Only this one keeps the planned amount for the next (owner decision)', async () => {
    const chq = accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' }));
    const pair = testTransfer('tg', 'default' as AccountId, 'chq' as AccountId, {
      title: 'Float',
      status: 'scheduled',
      occurredOn: day('2026-12-10'),
      dueOn: day('2026-12-10'),
      scheduleKind: 'repeating',
      repeatEvery: 1,
      repeatUnit: 'monthly',
      seriesId: 's1',
      seriesOn: day('2026-12-10'),
    });
    const app = openSchedule('/entries/tg-in', [chq, ...entrySeed(pair)]);
    const dialog = await screen.findByRole('dialog');
    const amount = await within(dialog).findByLabelText('Amount');
    await app.user.clear(amount);
    await app.user.type(amount, '20');
    await app.user.click(press(dialog, 'Mark paid'));
    const ask = await screen.findByRole('dialog', { name: 'Use 20.00 for later ones too?' });
    expect(within(ask).getByText('This transfer repeats.')).toBeVisible();
    await app.user.click(within(ask).getByRole('button', { name: 'Only this one' }));
    await vi.waitFor(async () => {
      expect(await app.rows()).toMatchObject([
        { status: 'posted', amount: 2000 },
        { status: 'posted', amount: 2000 },
        { status: 'scheduled', amount: 1200, due_on: '2027-01-10' },
        { status: 'scheduled', amount: 1200, due_on: '2027-01-10' },
      ]);
    });
  });
});
