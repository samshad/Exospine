/** #714: a Balance Correction is one counted balance on one day, so it must never repeat. */
import { entrySeed, testAccount, testEntry } from '@/db/testing';
import {
  balanceCorrectionEntry,
  type CivilDate,
  type Entry,
  type EntryId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { closed, editor, openSchedule, startClock, type User } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const CORRECTION = testEntry({
  kind: 'balance-correction',
  categoryId: null,
  title: 'Balance correction',
  amount: 5000 as MinorUnits,
  note: 'Counted',
});
const SCHEDULE = {
  dueOn: '2026-12-12' as CivilDate,
  repeatEvery: 1,
  repeatUnit: 'monthly' as const,
};
const CARRYING: Entry = { ...CORRECTION, ...SCHEDULE, scheduleKind: 'repeating' };
const WAITING: Entry = {
  ...CARRYING,
  id: 'w1' as EntryId,
  status: 'scheduled',
  occurredOn: '2027-01-05' as CivilDate,
  dueOn: '2027-01-05' as CivilDate,
  seriesId: 'w1',
  seriesOn: '2027-01-05' as CivilDate,
};

async function open(entry = CORRECTION) {
  const app = openSchedule('/entries', entrySeed([entry]));
  await app.user.click(await screen.findByRole('button', { name: /balance/i }));
  return { ...app, dialog: await editor('Edit entry') };
}

async function saveNote(user: User, dialog: HTMLElement, text = ' twice') {
  const more = within(dialog).queryByRole('button', { name: 'More options' });
  if (more !== null) await user.click(more);
  await user.type(within(dialog).getByLabelText('Note (optional)'), text);
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await closed('Edit entry');
}

const stored = async (rows: ReturnType<typeof openSchedule>['rows']) =>
  (await rows()).map((row) => `${String(row.status)} ${String(row.amount)} ${String(row.due_on)}`);

const scheduleControl = (dialog: HTMLElement) =>
  within(dialog).queryByRole('radiogroup', { name: 'Schedule' });

describe('a paid Balance Correction in the editor (#714, way 1)', () => {
  it('offers no Schedule on a paid correction', async () => {
    const { dialog, user, rows } = await open();
    expect(scheduleControl(dialog)).toBeNull();
    await saveNote(user, dialog);
    expect(await stored(rows)).toEqual(['posted 5000 null']);
  });

  it("offers no Schedule on an Account's starting balance", async () => {
    const starting = balanceCorrectionEntry({
      id: 'start' as EntryId,
      account: testAccount(),
      direction: 'inflow',
      amount: 5000 as MinorUnits,
      occurredOn: '2026-12-01' as CivilDate,
      title: 'Starting balance',
      now: utcMillis(1),
    });
    const { dialog } = await open(starting);
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeVisible();
    expect(scheduleControl(dialog)).toBeNull();
  });
});

describe('a paid correction that already carries a schedule and no Series (#714, way 2)', () => {
  it.each(['repeating', 'subscription'] as const)(
    'makes no next one when only the note changes (%s)',
    async (scheduleKind) => {
      const { dialog, user, rows } = await open({ ...CARRYING, scheduleKind });
      await saveNote(user, dialog);
      expect(await stored(rows)).toEqual(['posted 5000 2026-12-12']);
    },
  );

  it('makes no next one when the note is saved twice, the dialog opened again', async () => {
    const { dialog, user, rows } = await open(CARRYING);
    await saveNote(user, dialog);
    await user.click(await screen.findByRole('button', { name: /balance/i }));
    await saveNote(user, await editor('Edit entry'), ' again');
    expect(await stored(rows)).toEqual(['posted 5000 2026-12-12']);
  });

  it.each(['refuse', 'loseAnswer'] as const)(
    'keeps one row and no next one when the note save fails once (%s)',
    async (fault) => {
      const app = await openKeptApp(`/entries/${CARRYING.id}`, entrySeed([CARRYING]));
      const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
      await within(dialog).findByLabelText('Amount');
      await app.settle();
      app[fault]();
      await app.user.click(within(dialog).getByRole('button', { name: 'More options' }));
      await app.user.type(within(dialog).getByLabelText('Note (optional)'), ' twice');
      await app.user.click(within(dialog).getByRole('button', { name: 'Save' }));
      await app.settle();
      await app.mend();
      expect(
        await app.query('SELECT note, series_id, next_occurrence_created FROM entries'),
      ).toEqual([{ note: 'Counted twice', series_id: null, next_occurrence_created: 0 }]);
      expect(app.unsaved()).toBe(0);
      app.stop();
    },
  );
});

describe('a waiting correction in the editor (#714)', () => {
  const row = async (rows: ReturnType<typeof openSchedule>['rows']) =>
    (await rows()).map((each) => ({
      status: each.status,
      due_on: each.due_on,
      occurred_on: each.occurred_on,
      amount: each.amount,
      series_id: each.series_id,
    }));

  it('locks the date, saves only the note and offers Delete', async () => {
    const app = openSchedule(`/entries/${WAITING.id}`, entrySeed([WAITING]));
    const dialog = await editor('Edit entry');
    expect(scheduleControl(dialog)).toBeNull();
    // Every way to change the date is drawn and locked.
    const date = within(dialog).getByRole('group', { name: 'Date' });
    expect(within(date).getByRole('button', { name: 'Today' })).toBeDisabled();
    expect(within(date).getByRole('button', { name: 'Yesterday' })).toBeDisabled();
    expect(within(date).getByLabelText('Pick a date')).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Use original date' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Delete' })).toBeVisible();
    const before = await row(app.rows);
    await saveNote(app.user, dialog);
    expect(await row(app.rows)).toEqual(before);
    expect(before).toEqual([
      {
        status: 'scheduled',
        due_on: '2027-01-05',
        occurred_on: '2027-01-05',
        amount: 5000,
        series_id: 'w1',
      },
    ]);
  });
});
