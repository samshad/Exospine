import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { closed, editor, openSchedule, setDate, type User } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z')); // Dec 12 in Halifax
});
afterEach(() => {
  vi.useRealTimers();
});

const REFUSED = "A counted balance can't be in the future.";
const NOTE = 'This date is in the future.';

const CORRECTION = testEntry({
  kind: 'balance-correction',
  categoryId: null,
  title: 'Balance correction',
  amount: 5000 as never,
  note: 'Counted',
});
const AHEAD = { ...CORRECTION, occurredOn: '2027-01-10' as CivilDate };

async function reopen(user: User) {
  await user.click(await screen.findByRole('button', { name: /Balance correction/ }));
  return editor('Edit entry');
}

async function open(entry = CORRECTION) {
  const app = openSchedule('/entries', entrySeed([entry]));
  return { ...app, dialog: await reopen(app.user) };
}

const storedDates = async (rows: ReturnType<typeof openSchedule>['rows']) =>
  (await rows()).map((row) => row.occurred_on);

const picker = (dialog: HTMLElement) => within(dialog).getByLabelText('Pick a date');

async function save(user: User, dialog: HTMLElement) {
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
}

async function expectRefused(dialog: HTMLElement) {
  expect(await within(dialog).findByText(REFUSED)).toBeVisible();
  expect(picker(dialog)).toHaveFocus();
  expect(picker(dialog)).toHaveAttribute('aria-invalid', 'true');
  expect(picker(dialog)).toHaveAccessibleDescription(REFUSED);
  expect(within(dialog).queryByText(NOTE)).not.toBeInTheDocument();
}

describe('editing the date of a Balance Correction', () => {
  it('marks the Date field and moves the focus to it on a refused Save', async () => {
    const { dialog, user, rows } = await open();
    setDate(dialog, '2026-12-13');
    expect(within(dialog).getByText(NOTE)).toBeVisible();
    expect(within(dialog).queryByText(REFUSED)).not.toBeInTheDocument();

    await save(user, dialog);
    await expectRefused(dialog);
    expect(await storedDates(rows)).toEqual(['2026-12-12']);
  });

  it('clears the refusal with Today, and then saves', async () => {
    const past = { ...CORRECTION, occurredOn: '2026-12-01' as CivilDate };
    const { dialog, user, rows } = await open(past);
    setDate(dialog, '2026-12-13');
    await save(user, dialog);
    await expectRefused(dialog);

    await user.click(within(dialog).getByRole('button', { name: 'Today' }));
    expect(within(dialog).queryByText(REFUSED)).not.toBeInTheDocument();
    expect(picker(dialog)).not.toHaveAttribute('aria-invalid');
    await save(user, dialog);
    await closed('Edit entry');

    expect(await storedDates(rows)).toEqual(['2026-12-12']);
    expect(picker(await reopen(user))).toHaveValue('2026-12-12');
  });

  it('clears the refusal with a picked date, and refuses another future date again', async () => {
    const { dialog, user, rows } = await open();
    setDate(dialog, '2026-12-13');
    await save(user, dialog);
    await expectRefused(dialog);

    setDate(dialog, '2026-12-20');
    expect(within(dialog).queryByText(REFUSED)).not.toBeInTheDocument();
    expect(within(dialog).getByText(NOTE)).toBeVisible();
    await save(user, dialog);
    await expectRefused(dialog);
    expect(await storedDates(rows)).toEqual(['2026-12-12']);
  });

  it("saves the new day's date when the editor was left open over midnight", async () => {
    vi.setSystemTime(new Date('2026-12-13T03:55:00Z')); // Dec 12, 23:55 in Halifax
    const { dialog, user, rows } = await open();
    act(() => {
      vi.advanceTimersByTime(10 * 60 * 1000);
    });
    setDate(dialog, '2026-12-13');
    await save(user, dialog);
    await closed('Edit entry');
    expect(await storedDates(rows)).toEqual(['2026-12-13']);
  });
});

describe('a Balance Correction already dated in the future', () => {
  it('saves a changed note and keeps its date', async () => {
    const { dialog, user, rows } = await open(AHEAD);
    await user.click(within(dialog).getByRole('button', { name: 'More options' }));
    await user.type(within(dialog).getByLabelText('Note (optional)'), ' twice');
    await save(user, dialog);
    await closed('Edit entry');

    expect(await storedDates(rows)).toEqual(['2027-01-10']);
    const again = await reopen(user);
    await user.click(within(again).getByRole('button', { name: 'More options' }));
    expect(within(again).getByLabelText('Note (optional)')).toHaveValue('Counted twice');
  });

  it('saves when it is moved to today', async () => {
    const { dialog, user, rows } = await open(AHEAD);
    await user.click(within(dialog).getByRole('button', { name: 'Today' }));
    await save(user, dialog);
    await closed('Edit entry');
    expect(await storedDates(rows)).toEqual(['2026-12-12']);
  });

  it('is refused when it is moved to another future date', async () => {
    const { dialog, user, rows } = await open(AHEAD);
    setDate(dialog, '2027-01-11');
    await save(user, dialog);
    await expectRefused(dialog);
    expect(await storedDates(rows)).toEqual(['2027-01-10']);
  });
});
