import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId, MinorUnits } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';
import { setDate } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const lunch = testEntry({
  id: 'lunch' as EntryId,
  title: 'Lunch',
  amount: 2500 as MinorUnits,
  occurredOn: '2026-12-13' as CivilDate,
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-14T03:58:00Z')); // Dec 13, 23:58 in Halifax
});
afterEach(() => {
  vi.useRealTimers();
});

/** Moves the fake clock two minutes on, past local midnight. */
function crossMidnight() {
  act(() => {
    vi.advanceTimersByTime(2 * 60 * 1000);
  });
}

describe('Entries roll over at midnight', () => {
  it('relabels the list and dates a new Entry on the new day', async () => {
    renderApp({ path: '/entries', seed: [...ONBOARDED, ...entrySeed([lunch])] });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    expect(await screen.findByText('Today · Dec 13')).toBeInTheDocument();

    crossMidnight();
    expect(await screen.findByText('Yesterday · Dec 13')).toBeInTheDocument();
    expect(screen.queryByText('Today · Dec 13')).toBeNull();

    const [link] = await screen.findAllByRole('link', { name: 'New Entry' });
    if (!link) throw new Error('no New Entry link');
    await user.click(link);
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    await user.type(await within(dialog).findByLabelText('Amount'), '8');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New entry' })).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Today · Dec 14')).toBeInTheDocument();
  });

  it('keeps the date an open new-Entry editor already shows', async () => {
    renderApp({ path: '/entries/new', seed: ONBOARDED });
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    expect(await within(dialog).findByLabelText('Pick a date')).toHaveValue('2026-12-13');

    crossMidnight();
    expect(await within(dialog).findByRole('button', { name: 'Yesterday' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(dialog).getByLabelText('Pick a date')).toHaveValue('2026-12-13');
  });

  it.each([
    ['Entry', '/entries/new'],
    ['Transfer', '/entries/new?mode=transfer'],
  ])('takes the future note off an open new %s when its day comes', async (_name, path) => {
    renderApp({ path, seed: ONBOARDED });
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    await within(dialog).findByRole('group', { name: 'Date' });
    setDate(dialog, '2026-12-14');
    expect(within(dialog).getByText('This date is in the future.')).toBeVisible();

    crossMidnight();
    await waitFor(() => {
      expect(within(dialog).queryByText('This date is in the future.')).toBeNull();
    });
    expect(within(dialog).getByLabelText('Pick a date')).toHaveValue('2026-12-14');
  });

  it('keeps the date an open new-Transfer editor already shows', async () => {
    renderApp({ path: '/entries/new', seed: ONBOARDED });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const entry = await screen.findByRole('dialog', { name: 'New entry' });
    await user.click(await within(entry).findByRole('tab', { name: 'Transfer' }));
    // The Transfer form is a fresh dialog.
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    expect(await within(dialog).findByRole('combobox', { name: 'From' })).toBeInTheDocument();
    expect(await within(dialog).findByLabelText('Pick a date')).toHaveValue('2026-12-13');

    crossMidnight();
    expect(await within(dialog).findByRole('button', { name: 'Yesterday' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(dialog).getByLabelText('Pick a date')).toHaveValue('2026-12-13');
  });
});
