/** "Edit time" on an Entry without a time starts from the time now (#850). */
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { account } from './helpers/tax-payment';
import { amount, dialog, ID, openPayment, payment } from './helpers/tax-payment-editor';
import type { CivilDate } from '@/domain';

// Vitest runs in America/Halifax, four hours behind UTC in December.
const AT_14_30 = '2026-12-12T18:30:00Z';
const AT_MIDNIGHT = '2026-12-12T04:00:00Z';

afterEach(() => {
  vi.useRealTimers();
});

function clock(at: string) {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(at));
}

async function openUntimed(value = 12000, at = AT_14_30) {
  clock(at);
  const app = await openPayment(payment({ occurredOn: '2026-12-10' as CivilDate }, value), {
    path: '/entries',
  });
  const reopen = async () => {
    await app.go(`/entries/${ID}`);
    await amount();
  };
  await reopen();
  const storedTime = () => app.query('SELECT time_of_day FROM entries WHERE id = ?', [ID]);
  return { ...app, reopen, storedTime };
}

const time = () => within(dialog()).getByLabelText<HTMLInputElement>('Time');

describe.each([
  ['tax payment', 12000],
  ['tax refund', -12000],
])('Edit time on a saved %s without a time', (_name, value) => {
  it('shows the time now', async () => {
    const app = await openUntimed(value);
    await app.press('Edit time');
    expect(time().value).toBe('14:30');
  });

  it('saves the time now', async () => {
    const app = await openUntimed(value);
    await app.press('Edit time');
    await app.press('Save');
    expect(await app.storedTime()).toEqual([{ time_of_day: 52200 }]);
  });

  it('shows the saved time when opened again', async () => {
    const app = await openUntimed(value);
    await app.press('Edit time');
    await app.press('Save');
    await app.reopen();
    expect(time().value).toBe('14:30');
  });
});

describe('the time of a tax payment', () => {
  it('saves a typed time as typed, and no time once emptied', async () => {
    const app = await openUntimed();
    await app.press('Edit time');
    fireEvent.change(time(), { target: { value: '09:05' } });
    await app.press('Save');
    expect(await app.storedTime()).toEqual([{ time_of_day: 32700 }]);

    await app.reopen();
    fireEvent.change(time(), { target: { value: '' } });
    await app.press('Save');
    expect(await app.storedTime()).toEqual([{ time_of_day: null }]);
  });

  it('asks before Back drops an added time, and Discard leaves the row unchanged', async () => {
    const app = await openUntimed();
    const before = await app.query('SELECT * FROM entries');
    await app.press('Edit time');
    await app.go(-1);
    const prompt = await screen.findByRole('dialog', { name: 'Discard changes?' });
    await app.user.click(within(prompt).getByRole('button', { name: 'Discard' }));
    await app.settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.query('SELECT * FROM entries')).toEqual(before);
  });

  it('shows and saves midnight as 00:00, not as no time', async () => {
    const app = await openUntimed(12000, AT_MIDNIGHT);
    await app.press('Edit time');
    expect(time().value).toBe('00:00');
    await app.press('Save');
    expect(await app.storedTime()).toEqual([{ time_of_day: 0 }]);
  });
});

describe('Edit time on a Transfer', () => {
  it('saves the time now on both halves', async () => {
    clock(AT_14_30);
    const app = await openKeptApp('/entries/new?mode=transfer&from=default', [
      account('second', 'Savings'),
    ]);
    const inside = () => within(screen.getByRole('dialog'));
    await app.user.type(
      await within(await screen.findByRole('dialog')).findByLabelText('Amount'),
      '5',
    );
    await app.user.click(inside().getByRole('combobox', { name: 'To' }));
    await app.user.click(await screen.findByRole('option', { name: /Savings/ }));
    await app.user.click(inside().getByRole('button', { name: 'Edit time' }));
    expect(inside().getByLabelText<HTMLInputElement>('Time').value).toBe('14:30');
    await app.user.click(inside().getByRole('button', { name: 'Save' }));
    await app.settle();
    expect(await app.query('SELECT time_of_day FROM entries')).toEqual([
      { time_of_day: 52200 },
      { time_of_day: 52200 },
    ]);
  });
});
