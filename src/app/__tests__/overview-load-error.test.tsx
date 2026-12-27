import { entrySeed, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { CivilDate, Entry, EntryId, MinorUnits } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';

/** Overview's own error alert; the planning cards may hold alerts of their own. */
async function overviewAlert() {
  const message = await screen.findByText('Could not load the Overview.');
  const alert = message.closest('[role="alert"]');
  if (!(alert instanceof HTMLElement)) throw new Error('The Overview error is not in an alert.');
  return alert;
}

describe('Overview load error', () => {
  it('says the Overview could not load and offers Retry', async () => {
    const controlled = controlledStart(ONBOARDED);
    controlled.control.failReads = /FROM books/;
    renderApp({ start: controlled.start });

    const alert = await overviewAlert();
    expect(within(alert).getAllByRole('button', { name: 'Retry' })).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: 'Balances' })).not.toBeInTheDocument();
  });

  it('shows the cards after Retry once the read works', async () => {
    const user = userEvent.setup();
    const controlled = controlledStart(ONBOARDED);
    controlled.control.failReads = /FROM books/;
    renderApp({ start: controlled.start });

    await user.click(within(await overviewAlert()).getByRole('button', { name: 'Retry' }));
    controlled.control.failReads = null;
    await act(async () => {
      await user.click(within(await overviewAlert()).getByRole('button', { name: 'Retry' }));
    });

    expect(await screen.findByRole('heading', { name: 'Balances' })).toBeInTheDocument();
    expect(screen.queryByText('Could not load the Overview.')).not.toBeInTheDocument();
  });
});

const day = (value: string) => value as CivilDate;
const bill = (id: string, over: Partial<Entry> = {}) =>
  testEntry({
    id: id as EntryId,
    title: id,
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: day('2026-12-10'),
    dueOn: day('2026-12-10'),
    ...over,
  });
const PLANNED = [
  ...ONBOARDED,
  ...entrySeed([
    bill('Rent'),
    bill('Hosting', {
      scheduleKind: 'subscription',
      dueOn: day('2026-12-20'),
      occurredOn: day('2026-12-20'),
      repeatEvery: 1,
      repeatUnit: 'monthly',
      seriesId: 'Hosting',
      seriesOn: day('2026-12-20'),
    }),
  ]),
  budgetStatement(testBudget({ name: 'Food', startDate: day('2026-12-01') })),
  goalStatement(testGoal({ name: 'Holiday', targetAmount: 60000 as MinorUnits })),
];
const DUE_STRIP_READ = /e\.due_on, e\.occurred_on\) <= \?/;
const PLANNING_READS = [
  DUE_STRIP_READ,
  /e\.schedule_kind IN/,
  /FROM budgets/,
  /FROM goals/,
  /FROM loans/,
];

/** The patterns that match none of `reads`: each one a test uses must match a real read. */
const deadPatterns = (patterns: readonly RegExp[], reads: readonly string[]) =>
  patterns.filter((pattern) => !reads.some((sql) => pattern.test(sql)));

/** A pattern for `controlledStart` that puts every read it is asked about in `reads`. */
const watching = (reads: string[], matches: (sql: string) => boolean): RegExp =>
  Object.assign(/^$/, {
    test: (sql: string) => {
      reads.push(sql);
      return matches(sql);
    },
  });

const CARDS = [
  { card: 'Due Strip', fail: DUE_STRIP_READ, text: 'Could not load your entries.' },
  { card: 'Repeating costs', fail: /e\.schedule_kind IN/, text: 'Could not load your entries.' },
  { card: 'Budgets', fail: /FROM budgets/, text: 'Could not load your budgets.' },
  { card: 'Goals & Loans', fail: /FROM goals/, text: 'Could not load your goals and loans.' },
];
const PLANNING_REGIONS = ['Due now', 'Repeating costs', 'Budgets', 'Goals & Loans'];

describe('Overview planning cards while loading and failing', () => {
  beforeEach(startClock);
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps every planning card blank while it loads, with no empty text or error (story 63)', async () => {
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    const controlled = controlledStart(PLANNED);
    const reads: string[] = [];
    controlled.control.holdReads = {
      match: watching(reads, (sql) => PLANNING_READS.some((pattern) => pattern.test(sql))),
      until,
    };
    renderApp({ start: controlled.start });
    expect(await screen.findByRole('heading', { name: 'Balances' })).toBeVisible();
    // On a slow machine a card sends its read after the heading is there.
    await waitFor(() => {
      expect(deadPatterns(PLANNING_READS, reads)).toEqual([]);
    });
    for (const name of PLANNING_REGIONS) expect(screen.queryByRole('region', { name })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/^No budgets yet|^No goals or loans yet/)).toBeNull();
    await act(async () => {
      release();
      await until;
    });
    for (const name of PLANNING_REGIONS) {
      expect(await screen.findByRole('region', { name })).toBeVisible();
    }
  });

  it('shows one Retry for a failed Overview part and re-reads only that part (story 64)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const controlled = controlledStart(PLANNED);
    const firstReads: string[] = [];
    controlled.control.failReads = watching(firstReads, (sql) => sql.includes('AS category_kind'));
    renderApp({ start: controlled.start });
    const alert = await overviewAlert();
    expect(within(alert).getAllByRole('button', { name: 'Retry' })).toHaveLength(1);
    // The planning cards stay up beside the Overview's own error.
    for (const name of PLANNING_REGIONS) {
      expect(await screen.findByRole('region', { name })).toBeVisible();
    }
    const reads: string[] = [];
    // A read watcher: it records every read Retry makes and never fails one.
    controlled.control.failReads = watching(reads, () => false);
    await act(async () => {
      await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    });
    expect(await screen.findByRole('heading', { name: 'Balances' })).toBeVisible();
    expect(screen.queryByText('Could not load the Overview.')).toBeNull();
    // The failed month totals are read again; nothing that loaded is: not the Books, the planning cards or the cash-flow day read.
    expect(reads.some((sql) => sql.includes('AS category_kind'))).toBe(true);
    const loaded = [/FROM books/, ...PLANNING_READS, /e\.occurred_on AS day/];
    expect(deadPatterns([/FROM books/, ...PLANNING_READS], firstReads)).toEqual([]);
    expect(reads.filter((sql) => loaded.some((pattern) => pattern.test(sql)))).toEqual([]);
  });

  it.each(CARDS)(
    'shows $card its own error with Retry and blanks nothing else (story 65)',
    async ({ card, fail, text }) => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const controlled = controlledStart(PLANNED);
      controlled.control.failReads = fail;
      renderApp({ start: controlled.start });
      const alerts = await screen.findAllByRole('alert');
      expect(alerts).toHaveLength(1);
      const [alert] = alerts;
      if (alert === undefined) throw new Error('no alert');
      expect(alert).toHaveTextContent(text);
      expect(screen.queryByText('Could not load the Overview.')).toBeNull();
      expect(await screen.findByRole('heading', { name: 'Balances' })).toBeVisible();
      const own = card === 'Due Strip' ? 'Due now' : card;
      for (const name of PLANNING_REGIONS.filter((region) => region !== own)) {
        expect(await screen.findByRole('region', { name })).toBeVisible();
      }
      controlled.control.failReads = null;
      await user.click(within(alert).getByRole('button', { name: 'Retry' }));
      expect(await screen.findByRole('region', { name: own })).toBeVisible();
      expect(screen.queryByRole('alert')).toBeNull();
    },
  );
});
