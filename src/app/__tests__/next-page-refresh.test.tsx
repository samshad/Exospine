// @vitest-environment jsdom
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import { type AccountId, type CivilDate, type EntryId, type GoalId, utcMillis } from '@/domain';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/db/repositories/entries-repository', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ENTRY_PAGE_SIZE: 5,
}));

const LIST_READ = /ORDER BY[\s\S]*LIMIT \?/;
const CHQ = 'chq' as AccountId;
const GOAL = 'trip' as GoalId;
const row = (n: number) =>
  testEntry({
    id: `row${String(n)}` as EntryId,
    accountId: CHQ,
    goalId: GOAL,
    title: `Row-${String(n)}`,
    occurredOn: '2026-12-10' as CivilDate,
    createdAt: utcMillis(n),
  });

let reachEnd: () => void = () => undefined;

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      readonly seen: (items: { isIntersecting: boolean }[]) => void;
      constructor(seen: (items: { isIntersecting: boolean }[]) => void) {
        this.seen = seen;
      }
      observe() {
        reachEnd = () => {
          this.seen([{ isIntersecting: true }]);
        };
      }
      disconnect() {
        return undefined;
      }
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const pause = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 150)));
const rows = () => screen.queryAllByRole('button', { name: /Row-\d+/ });
const shown = (count: number) =>
  waitFor(() => {
    expect(rows()).toHaveLength(count);
  });
const loadMore = () => screen.getByRole('button', { name: 'Load more' });

/** 14 Entries, 5 a page. `refresh` starts a refresh that waits until it is let go, well or failed. */
async function open(path: string) {
  const { start, control, write } = controlledStart([
    ...ONBOARDED,
    accountStatement(testAccount({ id: CHQ, name: 'Chequing' })),
    goalStatement(testGoal({ id: GOAL, name: 'Trip' })),
    ...entrySeed(Array.from({ length: 14 }, (_, i) => row(i + 1))),
  ]);
  renderApp({ path, start });
  await shown(5);
  const refresh = async () => {
    let end: (fails: boolean) => void = () => undefined;
    const until = new Promise<void>((resolve, reject) => {
      end = (fails) => {
        if (fails) reject(new Error('disk read failed'));
        else resolve();
      };
    });
    control.holdReads = { match: LIST_READ, until };
    act(() => {
      window.dispatchEvent(new Event('visibilitychange'));
    });
    await pause();
    return async (how: 'well' | 'failed') => {
      control.holdReads = null;
      end(how === 'failed');
      await pause();
    };
  };
  return { write, refresh };
}

describe('a next page asked for during a refresh', () => {
  it.each([
    ['the List of a Custom Report', '/reports/custom'],
    ['the Entries of a Goal', '/plan/goals/trip'],
  ])('leaves the restored Entry in %s', async (_, path) => {
    const { write, refresh } = await open(path);
    await write(entrySeed([row(99)]));
    const finish = await refresh();
    act(() => {
      reachEnd();
    });
    await finish('well');
    expect(await screen.findByRole('button', { name: /Row-99/ })).toBeInTheDocument();
  });

  it.each([
    ['one press', 1],
    ['two quick presses', 2],
  ])('loads exactly one more page of an Account after %s of "Load more"', async (_, presses) => {
    const { write, refresh } = await open('/accounts/chq');
    await write(entrySeed([row(99)]));
    const finish = await refresh();
    for (let i = 0; i < presses; i += 1) await userEvent.click(loadMore());
    await finish('well');
    await shown(10);
    await pause();
    expect(rows()).toHaveLength(10);
    expect(screen.getByRole('button', { name: /Row-99/ })).toBeInTheDocument();
  });

  it('keeps the error of a failed refresh of a Goal while the end of its list is in view', async () => {
    const { write, refresh } = await open('/plan/goals/trip');
    await write(entrySeed([row(99)]));
    const finish = await refresh();
    await finish('failed');
    act(() => {
      reachEnd();
    });
    await pause();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('button', { name: /Row-99/ })).toBeInTheDocument();
  });

  it('says that a refresh failed, and "Load more" works again after Retry', async () => {
    const { write, refresh } = await open('/accounts/chq');
    await write(entrySeed([row(99)]));
    const finish = await refresh();
    await userEvent.click(loadMore());
    await finish('failed');
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await shown(5);
    expect(screen.getByRole('button', { name: /Row-99/ })).toBeInTheDocument();
    expect(loadMore()).toBeEnabled();
    await userEvent.click(loadMore());
    await shown(10);
  });
});
