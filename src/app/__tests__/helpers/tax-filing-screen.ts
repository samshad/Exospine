import type { Database } from '@/db';
import { entrySeed, testBook } from '@/db/testing';
import type { BookId, CivilDate, TaxFiling } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, vi } from 'vitest';

import { controlledStart } from './controlled-start';
import { renderApp } from './render-app';
import { sale, taxSeed } from './tax-entry-seed';
import { taxFiling } from './tax-filing-seed';

export const CONSULTING = testBook({
  id: 'consulting' as BookId,
  name: 'Consulting',
  sortOrder: 5,
});
export const OLD = testBook({
  id: 'old' as BookId,
  name: 'Old Studio',
  sortOrder: 6,
  isArchived: true,
});
export const PAGE = '/reports/tax?period=2026-Q3&book=all';
export const MARK = 'Mark Q3 2026 as Filed';

export const filed = (id: string, from: string, to: string, over: Partial<TaxFiling> = {}) =>
  taxFiling(id, { periodStart: from as CivilDate, periodEnd: to as CivilDate, ...over });
export const q3 = (over: Partial<TaxFiling> = {}) => filed('q3', '2026-07-01', '2026-09-30', over);

interface Options {
  readonly seed?: Parameters<typeof controlledStart>[0];
  readonly fail?: RegExp;
  /** The whole seed, in place of the usual one. */
  readonly only?: Parameters<typeof controlledStart>[0];
}

export function open(path = PAGE, { seed = [], fail, only }: Options = {}) {
  const controlled = controlledStart(only ?? taxSeed(...entrySeed([sale('Sale')]), ...seed));
  if (fail !== undefined) controlled.control.failReads = fail;
  let database: Database | null = null;
  let run: (sql: string) => Promise<readonly unknown[]> = () => Promise.resolve([]);
  const rendered = renderApp({
    path,
    start: async () => {
      const result = await controlled.start();
      if (result.kind === 'ready') {
        database = result.database;
        const { client } = database;
        run = (sql) => client.query(sql, []);
      }
      return result;
    },
  });
  const hold = (match: RegExp) => {
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    controlled.control.holdReads = { match, until };
    return async () => {
      controlled.control.holdReads = null;
      await act(async () => {
        release();
        await Promise.resolve();
      });
    };
  };
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const rows = () =>
    run(
      `SELECT period_start, period_end, filed_on, book_id, note FROM tax_filings
       ORDER BY created_at, book_id`,
    );
  const tracker = () => {
    if (database === null) throw new Error('not ready');
    return database.tracker;
  };
  return { ...rendered, controlled, hold, user, rows, tracker, run: (sql: string) => run(sql) };
}

export type App = ReturnType<typeof open>;

export const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));
/** Has the screen read its data again, as when the app comes back into view. */
export const refresh = async () => {
  act(() => {
    window.dispatchEvent(new Event('visibilitychange'));
  });
  await settle();
};

export const report = () => screen.findByRole('region', { name: 'Tax Report' });
export const section = async (heading: string | RegExp) =>
  within(await report()).findByRole('region', { name: heading });
export const markButton = async (name = MARK) =>
  within(await report()).findByRole('button', { name });
export const press = async (app: App, name: string) => {
  await app.user.click(within(await screen.findByRole('dialog')).getByRole('button', { name }));
};
export const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
