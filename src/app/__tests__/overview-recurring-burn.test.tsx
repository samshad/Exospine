import { bookSeed, entrySeed, testBook, testEntry, testTransfer } from '@/db/testing';
import type { AccountId, BookId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { controlledStart } from './helpers/controlled-start';
import { series } from './helpers/overview-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { openSchedule, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});

const day = (value: string) => value as CivilDate;
const PATH = '/overview';
const card = () => screen.findByRole('region', { name: 'Repeating costs' });
const LINE = '$412.00 CAD a month · $4,944.00 CAD in the next 12 months';

describe('Overview Repeating costs card', () => {
  it('shows a line per currency, Main Currency first, each amount with its code (stories 31, 33, 60)', async () => {
    openSchedule(
      PATH,
      entrySeed([series('rent'), series('usd', { currency: 'USD', amount: 1000 as MinorUnits })]),
    );
    const region = await card();
    const lines = within(region)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(lines).toEqual([LINE, '$10.00 USD a month · $120.00 USD in the next 12 months']);
    expect(within(region).getByRole('heading', { name: 'Repeating costs' })).toBeVisible();
  });

  it('counts costs only: income and a Transfer never count (stories 32, 35)', async () => {
    const halves = testTransfer('t', 'cash' as AccountId, 'savings' as AccountId, {
      status: 'scheduled',
      scheduleKind: 'repeating',
      dueOn: day('2026-12-20'),
      occurredOn: day('2026-12-20'),
      repeatEvery: 1,
      repeatUnit: 'monthly',
      amount: 99900 as MinorUnits,
    });
    openSchedule(PATH, [
      ...entrySeed([
        series('rent'),
        series('pay', { direction: 'inflow', amount: 300000 as MinorUnits }),
        ...halves,
      ]),
    ]);
    const lines = within(await card()).getAllByRole('listitem');
    expect(lines.map((item) => item.textContent)).toEqual([LINE]);
  });

  it('has no card when only income or a Transfer repeats (story 35)', async () => {
    openSchedule(
      PATH,
      entrySeed([series('pay', { direction: 'inflow', amount: 300000 as MinorUnits })]),
    );
    await screen.findByRole('heading', { name: 'Recent Activity' });
    expect(screen.queryByRole('region', { name: 'Repeating costs' })).toBeNull();
  });

  it('shows the shared too-large text for a figure too large to count (story 36)', async () => {
    const huge = 9_000_000_000_000_000 as MinorUnits;
    openSchedule(PATH, entrySeed([series('a', { amount: huge }), series('b', { amount: huge })]));
    expect((await within(await card()).findByRole('listitem')).textContent).toBe(
      'Too large to show · Too large to show',
    );
  });

  it('is one link to Subscriptions, a named region (stories 34, 66)', async () => {
    openSchedule(PATH, entrySeed([series('rent')]));
    const region = await card();
    expect(region.tagName).toBe('SECTION');
    const link = within(region).getByRole('link');
    expect(link).toHaveAttribute('href', '/entries/subscriptions');
    expect(link).toHaveTextContent('Repeating costs');
    expect(link).toHaveTextContent(LINE);
  });

  it('wraps its lines at 360 px between the two figures, never inside one (rule 12)', async () => {
    const width = window.innerWidth;
    window.innerWidth = 360;
    try {
      openSchedule(PATH, entrySeed([series('rent')]));
      const region = await card();
      const line = within(region).getByRole('list').firstElementChild;
      expect(line).toHaveClass('break-words');
      const figures = line?.querySelectorAll('span');
      expect(Array.from(figures ?? []).map((span) => span.textContent)).toEqual([
        '$412.00 CAD a month',
        '$4,944.00 CAD in the next 12 months',
      ]);
      figures?.forEach((span) => {
        expect(span).toHaveClass('whitespace-nowrap');
      });
      expect(line).toHaveTextContent(LINE);
      expect(region.innerHTML).not.toMatch(/overflow-x|min-w-\[/);
    } finally {
      window.innerWidth = width;
    }
  });

  it('follows the Book scope (story 59)', async () => {
    const studio = testBook({ id: 'studio' as BookId, name: 'Studio' });
    openSchedule(PATH, [
      ...bookSeed([studio, testBook({ id: 'other' as BookId, name: 'Other', sortOrder: 2 })]),
      ...entrySeed([
        series('rent'),
        series('paint', { bookId: studio.id, currency: 'USD', amount: 1000 as MinorUnits }),
      ]),
    ]);
    expect(await within(await card()).findAllByRole('listitem')).toHaveLength(2);
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: studio.id } });
    });
    await waitFor(() => {
      expect(
        within(screen.getByRole('region', { name: 'Repeating costs' })).getAllByRole('listitem'),
      ).toHaveLength(1);
    });
    expect(within(await card()).getByRole('listitem')).toHaveTextContent('USD');
  });

  it('shows its own error with Retry and blanks nothing else (story 65)', async () => {
    const controlled = controlledStart([...ONBOARDED, ...entrySeed([series('rent')])]);
    controlled.control.failReads = /e\.schedule_kind IN/;
    renderApp({ path: PATH, start: controlled.start });
    const alert = (await screen.findByText('Could not load your entries.')).closest(
      '[role="alert"]',
    );
    if (!(alert instanceof HTMLElement)) throw new Error('no alert');
    expect(await screen.findByRole('heading', { name: 'Balances' })).toBeVisible();
    expect(screen.queryByText('Could not load the Overview.')).toBeNull();
    controlled.control.failReads = null;
    await userEvent.setup().click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await card()).toBeVisible();
  });

  it('keeps its own error with Retry under the welcome card (stories 61, 65)', async () => {
    const controlled = controlledStart(ONBOARDED);
    controlled.control.failReads = /e\.schedule_kind IN/;
    renderApp({ start: controlled.start });
    expect(await screen.findByRole('region', { name: 'Welcome' })).toBeVisible();
    const alert = (await screen.findByText('Could not load your entries.')).closest(
      '[role="alert"]',
    );
    if (!(alert instanceof HTMLElement)) throw new Error('no alert');
    expect(within(alert).getByRole('button', { name: 'Retry' })).toBeVisible();
  });

  it('reserves no space while its read is pending, then appears (D3)', async () => {
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    const controlled = controlledStart([...ONBOARDED, ...entrySeed([series('rent')])]);
    controlled.control.holdReads = { match: /e\.schedule_kind IN/, until };
    renderApp({ path: PATH, start: controlled.start });
    await screen.findByRole('heading', { name: 'Recent Activity' });
    expect(screen.queryByRole('region', { name: 'Repeating costs' })).toBeNull();
    expect(document.querySelector('[aria-hidden="true"].h-24')).toBeNull();
    await act(async () => {
      release();
      await until;
    });
    expect(await card()).toBeVisible();
  });

  it('sits between the cash flow and Recent Activity (stories 19, 31)', async () => {
    openSchedule(PATH, entrySeed([series('rent'), testEntry({ id: 'milk' as EntryId })]));
    const burn = await card();
    const cashFlow = await screen.findByRole('region', { name: 'December cash flow' });
    const recent = await screen.findByRole('heading', { name: 'Recent Activity' });
    const before = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(cashFlow, burn)).toBe(true);
    expect(before(burn, recent)).toBe(true);
  });
});
