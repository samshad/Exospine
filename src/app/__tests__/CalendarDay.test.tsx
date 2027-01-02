import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId, MinorUnits } from '@/domain';
import type { Statement } from '@/db';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const day = (value: string) => value as CivilDate;
const id = (value: string) => value as EntryId;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

const spend = (name: string, date: string, over = {}) =>
  testEntry({
    id: id(name),
    title: name,
    occurredOn: day(date),
    amount: 1200 as MinorUnits,
    ...over,
  });

function open(seed: readonly Statement[] = []) {
  renderApp({ path: '/entries/calendar', seed: [...ONBOARDED, ...seed] });
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

const dayButton = (name: RegExp) => screen.findByRole('button', { name });
const card = async (label: string) => screen.findByRole('region', { name: label });

describe('Calendar day card', () => {
  it('shows the tapped day with its totals and rows, and a row opens its Entry (story 84)', async () => {
    const user = open(entrySeed([spend('Lunch', '2026-12-03'), spend('Fuel', '2026-12-05')]));
    expect(await card('Today · Dec 12')).toBeInTheDocument();
    await user.click(await dayButton(/December 3, 2026/));
    const dayCard = await card('Dec 3, 2026');
    expect(within(dayCard).getByText('Lunch')).toBeInTheDocument();
    expect(within(dayCard).getByText('Spending')).toBeInTheDocument();
    expect(within(dayCard).queryByText('Fuel')).toBeNull();
    await user.click(within(dayCard).getByRole('button', { name: /Lunch/ }));
    expect(await screen.findByRole('dialog', { name: 'Edit entry' })).toBeInTheDocument();
    expect(
      await within(await screen.findByRole('dialog')).findByDisplayValue('Lunch'),
    ).toBeInTheDocument();
  });

  it('opens the editor on the day after a double-tap (story 84)', async () => {
    const user = open();
    await user.dblClick(await dayButton(/December 20, 2026/));
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    expect((await within(dialog).findAllByText(/Dec 20, 2026/)).length).toBeGreaterThan(0);
  });

  it('double-tapping a day opens the editor on that cell, not the selected day (story 84)', async () => {
    open();
    await card('Today · Dec 12');
    const cell = await dayButton(/December 20, 2026/);
    act(() => {
      cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    expect((await within(dialog).findAllByText(/Dec 20, 2026/)).length).toBeGreaterThan(0);
  });

  describe('opens New Entry over the Calendar, not the Entries list (03 l.48)', () => {
    const expectCalendarBeneath = async () => {
      expect(await screen.findByRole('dialog', { name: 'New entry' })).toBeInTheDocument();
      // The dialog hides the page beneath from the accessibility tree, so look past it.
      expect(screen.getByRole('heading', { name: 'Calendar', hidden: true })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Entries', hidden: true })).toBeNull();
    };

    it('from the header', async () => {
      const user = open();
      await user.click(await screen.findByRole('link', { name: 'New Entry' }));
      await expectCalendarBeneath();
    });

    it('from the day card', async () => {
      const user = open();
      const dayCard = await card('Today · Dec 12');
      await user.click(within(dayCard).getByRole('link', { name: /New Entry/ }));
      await expectCalendarBeneath();
    });

    it('from a double-tap on a day', async () => {
      const user = open();
      await user.dblClick(await dayButton(/December 20, 2026/));
      await expectCalendarBeneath();
    });
  });

  it('adds an Entry from the card on the selected day (story 85)', async () => {
    const user = open();
    await user.click(await dayButton(/December 20, 2026/));
    const dayCard = await card('Dec 20, 2026');
    const link = within(dayCard).getByRole('link', { name: /New Entry/ });
    expect(link).toHaveAttribute('href', '/entries/new?date=2026-12-20');
    await user.click(link);
    expect(await screen.findByRole('dialog', { name: 'New entry' })).toBeInTheDocument();
  });

  it('says so when a day has no entries (story 86)', async () => {
    const user = open();
    await user.click(await dayButton(/December 20, 2026/));
    expect(
      within(await card('Dec 20, 2026')).getByText('No entries recorded on this date.'),
    ).toBeInTheDocument();
  });

  it('lists a Skipped row labelled Skipped, never counted, opening on tap (story 87)', async () => {
    const user = open(
      entrySeed([
        spend('Gym', '2026-12-05', { status: 'skipped', amount: 777 as MinorUnits }),
        spend('Lunch', '2026-12-05'),
      ]),
    );
    await user.click(await dayButton(/December 5, 2026/));
    const dayCard = await card('Dec 5, 2026');
    expect(within(dayCard).getByText('Skipped')).toBeInTheDocument();
    expect(within(dayCard).getByText('Gym')).toBeInTheDocument();
    const totals = within(dayCard).getByText('Spending').parentElement;
    expect(totals).toHaveTextContent(/12\.00/);
    expect(totals).not.toHaveTextContent(/19\.77|7\.77/);
    await user.click(within(dayCard).getByRole('button', { name: /Gym/ }));
    expect(
      await within(await screen.findByRole('dialog')).findByDisplayValue('Gym'),
    ).toBeInTheDocument();
  });
});
