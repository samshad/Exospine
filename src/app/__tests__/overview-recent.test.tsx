import type { Statement } from '@/db';
import {
  accountStatement,
  entrySeed,
  testAccount,
  testEntry,
  testTransferHalf,
} from '@/db/testing';
import type { AccountId, BookId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { moneyMatch } from '@/test/money-text';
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

const BUSINESS: Statement = {
  sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
    VALUES ('biz', 'Acme', 'business', 0, 0)`,
};
const BUSINESS_TWO: Statement = {
  sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
    VALUES ('biz2', 'Beta', 'business', 0, 0)`,
};
const CHEQUING: Statement = accountStatement(
  testAccount({ id: 'chq' as AccountId, name: 'Chequing', last4: '1234' }),
);
const half = (idValue: string, direction: 'outflow' | 'inflow', account: string, book?: string) =>
  testTransferHalf({
    id: id(idValue),
    transferGroup: 'g1',
    direction,
    accountId: account as AccountId,
    amount: 2500 as MinorUnits,
    occurredOn: day('2026-12-13'),
    ...(book === undefined ? {} : { bookId: book as BookId }),
  });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-13T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

describe('Overview Recent Activity', () => {
  it('shows at most 8 items, tomorrow first, and hides Entries older than two months', async () => {
    const entries = Array.from({ length: 10 }, (_, index) =>
      testEntry({
        id: id(`e${String(index)}`),
        title: `Item ${String(index)}`,
        occurredOn: day(`2026-12-${String(index + 1).padStart(2, '0')}`),
      }),
    );
    const seed = entrySeed([
      ...entries,
      testEntry({ id: id('tom'), title: 'Tomorrow', occurredOn: day('2026-12-14') }),
      testEntry({ id: id('old'), title: 'Too old', occurredOn: day('2026-10-12') }),
    ]);
    renderApp({ path: '/overview', seed: [...ONBOARDED, ...seed] });
    const heading = await screen.findByRole('heading', { name: 'Recent Activity' });
    const card = heading.closest('section');
    if (card === null) throw new Error('expected the card');
    const rows = await within(card).findAllByRole('button');
    expect(rows).toHaveLength(8);
    expect(rows[0]).toHaveTextContent('Tomorrow');
    expect(within(card).queryByText('Too old')).toBeNull();
  });

  it('shows only Posted Entries: a waiting or skipped one is left out (Q5)', async () => {
    const seed = entrySeed([
      testEntry({ id: id('paid'), title: 'Paid bill', occurredOn: day('2026-12-12') }),
      testEntry({
        id: id('wait'),
        title: 'Unpaid bill',
        status: 'scheduled',
        scheduleKind: 'upcoming',
        dueOn: day('2026-12-14'),
        occurredOn: day('2026-12-14'),
      }),
      testEntry({
        id: id('skip'),
        title: 'Skipped bill',
        status: 'skipped',
        occurredOn: day('2026-12-13'),
      }),
    ]);
    renderApp({ path: '/overview', seed: [...ONBOARDED, ...seed] });
    expect(await screen.findByRole('button', { name: /Paid bill/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Unpaid bill/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Skipped bill/ })).toBeNull();
  });

  it('keeps an Entry on the first day of the window and drops the day before', async () => {
    const seed = entrySeed([
      testEntry({ id: id('edge'), title: 'Edge', occurredOn: day('2026-10-13') }),
      testEntry({ id: id('out'), title: 'Outside', occurredOn: day('2026-10-12') }),
    ]);
    renderApp({ path: '/overview', seed: [...ONBOARDED, ...seed] });
    expect(await screen.findByRole('button', { name: /Edge/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Outside/ })).toBeNull();
  });

  it('shows a Transfer as one From → To row', async () => {
    const seed = entrySeed([half('out', 'outflow', 'chq'), half('in', 'inflow', 'default')]);
    renderApp({ path: '/overview', seed: [...ONBOARDED, CHEQUING, ...seed] });
    const row = await screen.findByRole('button', { name: /→/ });
    expect(row).toHaveTextContent('Chequing ••1234 → Cash');
    expect(screen.getAllByRole('button', { name: /→/ })).toHaveLength(1);
  });

  it('shows a cross-Book Transfer half signed when only one half is in the scope', async () => {
    useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'biz' as BookId } });
    const seed = entrySeed([half('out', 'outflow', 'chq'), half('in', 'inflow', 'default', 'biz')]);
    renderApp({
      path: '/overview',
      seed: [...ONBOARDED, BUSINESS, BUSINESS_TWO, CHEQUING, ...seed],
    });
    const row = await screen.findByRole('button', { name: moneyMatch('+$25.00 CAD') });
    expect(row).not.toHaveTextContent('→');
  });

  it('opens the Entry over the Overview when a row is tapped', async () => {
    const seed = entrySeed([
      testEntry({ id: id('a'), title: 'Coffee', occurredOn: day('2026-12-13') }),
    ]);
    renderApp({ path: '/overview', seed: [...ONBOARDED, ...seed] });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: /Coffee/ }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Your Money Overview', hidden: true }),
    ).toBeInTheDocument();
  });

  it('opens the Entries list from "See all →"', async () => {
    const seed = entrySeed([
      testEntry({ id: id('a'), title: 'Coffee', occurredOn: day('2026-12-13') }),
    ]);
    renderApp({ path: '/overview', seed: [...ONBOARDED, ...seed] });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const link = await screen.findByRole('link', { name: 'See all →' });
    expect(link).toHaveAttribute('href', '/entries');
    // With large text the link goes to a line of its own.
    expect(link.parentElement).toHaveClass('flex-wrap');
    await user.click(link);
    expect(await screen.findByRole('heading', { name: 'Entries' })).toBeInTheDocument();
  });

  it('says so when the last two months are empty but older Entries exist', async () => {
    const seed = entrySeed([testEntry({ id: id('old'), occurredOn: day('2026-01-05') })]);
    renderApp({ path: '/overview', seed: [...ONBOARDED, ...seed] });
    expect(await screen.findByText('No entries in the last two months.')).toBeInTheDocument();
  });
});
