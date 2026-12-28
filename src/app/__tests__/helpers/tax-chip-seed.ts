import type { Statement } from '@/db';
import { bookSeed, entrySeed } from '@/db/testing';
import {
  type BookId,
  type BookScope,
  type CivilDate,
  type Entry,
  type MinorUnits,
  type TaxFiling,
} from '@/domain';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, vi } from 'vitest';

import { useBookScopeStore } from '../../state/book-scope-store';
import { memoryStart, renderApp } from './render-app';
import { purchase, sale, SHOP, taxSeed } from './tax-entry-seed';
import { CONSULTING, filed, report } from './tax-filing-screen';

/** Halifax noon of the day every person stands on unless a test says otherwise. */
const TODAY = '2026-10-10T15:00:00Z';

export function startChipTest() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(TODAY));
  window.sessionStorage.clear();
}

export function endChipTest() {
  cleanup();
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
}

export const oneBook = (bookId: BookId): BookScope => ({ kind: 'one', bookId });
export const showBook = (bookId: BookId) => {
  act(() => {
    useBookScopeStore.setState({ scope: oneBook(bookId) });
  });
};

/** An Entry on `day` whose tax is `tax` minor units; `over` sets any other field. */
export const collected = (id: string, day: string, tax: number, over: Partial<Entry> = {}) =>
  sale(id, {
    occurredOn: day as CivilDate,
    amount: (tax * 10) as MinorUnits,
    taxAmount: tax as MinorUnits,
    ...over,
  });
const paid = (id: string, day: string, tax: number) =>
  purchase(id, {
    occurredOn: day as CivilDate,
    amount: (tax * 10) as MinorUnits,
    taxAmount: tax as MinorUnits,
  });

const byShop = (id: string, from: string, to: string, over: Partial<TaxFiling> = {}) =>
  filed(id, from, to, { bookId: SHOP.id, ...over });
const q2 = byShop('q2', '2026-04-01', '2026-06-30');
const q3 = byShop('q3', '2026-07-01', '2026-09-30');
const consulting = { bookId: CONSULTING.id };

export const shopOnly = (filings: readonly Statement[], entries: readonly Entry[]) =>
  taxSeed(...filings, ...entrySeed([...entries]));
const bothBooks = (filings: readonly Statement[], entries: readonly Entry[]) =>
  taxSeed(...bookSeed([CONSULTING]), ...filings, ...entrySeed([...entries]));

export const Q3_SALE = collected('third', '2026-08-10', 30_000);
const Q4_SALE = collected('fourth', '2026-10-05', 4_000);

/** The persons of the cases: what each has stored. */
export const PERSONS = {
  P1: shopOnly([q3], [Q3_SALE, Q4_SALE]),
  P2: shopOnly([q2], [Q3_SALE, Q4_SALE]),
  P3: shopOnly([q2], [paid('third', '2026-08-10', 8_500), Q4_SALE]),
  P4: shopOnly(
    [q2, byShop('labelled', '2026-07-01', '2026-09-30', { taxLabel: 'HST' })],
    [Q3_SALE, Q4_SALE],
  ),
  P5: shopOnly(
    [byShop('q3', '2026-07-01', '2026-09-30', { filedOn: '2026-09-20' as CivilDate })],
    [Q3_SALE],
  ),
  P6: shopOnly(
    [q3],
    [Q4_SALE, collected('dollars', '2026-10-06', 700, { currency: 'USD' as Entry['currency'] })],
  ),
  P7: bothBooks(
    [q3, filed('con', '2026-07-01', '2026-09-30', consulting)],
    [Q4_SALE, collected('con', '2026-10-06', 1_000, consulting)],
  ),
  P8: bothBooks(
    [q3, filed('con', '2026-04-01', '2026-06-30', consulting)],
    [Q3_SALE, collected('con', '2026-08-11', 31_000, consulting), Q4_SALE],
  ),
} as const;

/** The list of filings, not the cheaper question whether there is any. */
export const FILINGS_READ = /SELECT id,[^()]* FROM tax_filings/;
export const SWITCH_READ = /synced_settings[\s\S]*"taxEnabled"/;
/** The tax of all time and the period's read share their SQL; only the period's has a first day. */
export const EVER_READ = /^(?![\s\S]*occurred_on >= \?)[\s\S]*has_tax, COUNT\(\*\) AS entry_count/;
export const PERIOD_READ = /has_tax, COUNT\(\*\) AS entry_count[\s\S]*occurred_on >= \?/;

/**
 * Renders the app over `seed`, noting each read asked for, answered and failed. A read is matched with
 * its parameters, which `controlledStart` does not see: they alone tell the Tax switch from other settings.
 */
export function openChip(seed: readonly Statement[], path = '/overview') {
  const start = memoryStart(seed);
  const asked: string[] = [];
  const answered: string[] = [];
  const failed: string[] = [];
  let failing: RegExp | null = null;
  let held: { match: RegExp; until: Promise<void> } | null = null;
  const rendered = renderApp({
    path,
    start: async () => {
      const result = await start();
      if (result.kind !== 'ready') return result;
      const { client } = result.database;
      const source = { ...client };
      client.query = ((sql, params) => {
        const read = `${sql} ${JSON.stringify(params ?? [])}`;
        asked.push(read);
        if (failing?.test(read) === true) {
          failed.push(read);
          return Promise.reject(new Error('disk read failed'));
        }
        const wait = held?.match.test(read) === true ? held.until : Promise.resolve();
        return wait.then(() => source.query(sql, params)).finally(() => answered.push(read));
      }) as typeof client.query;
      return result;
    },
  });
  /** Holds every later read that matches, until the returned function is called. */
  const hold = (match: RegExp) => {
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    held = { match, until };
    return async () => {
      held = null;
      await act(async () => {
        release();
        await until;
      });
    };
  };
  const fail = (match: RegExp | null) => {
    failing = match;
  };
  const count = (reads: readonly string[], match: RegExp) =>
    reads.filter((read) => match.test(read)).length;
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  return {
    ...rendered,
    user,
    hold,
    fail,
    asked: (match: RegExp) => count(asked, match),
    answered: (match: RegExp) => count(answered, match),
    failed: (match: RegExp) => count(failed, match),
  };
}

export type ChipApp = ReturnType<typeof openChip>;

/**
 * Every link into the Tax Report: on Overview, the Tax Chip alone. `hidden` also finds it behind an
 * open editor.
 */
export const chips = ({ hidden = false } = {}) =>
  screen
    .queryAllByRole('link', { hidden })
    .filter((link) => link.getAttribute('href')?.startsWith('/reports/tax') === true);

/** Waits until the one chip reads exactly `text`. */
export async function chipReads(text: string): Promise<HTMLElement> {
  await waitFor(() => {
    expect(chips().map((link) => link.textContent)).toEqual([text]);
  });
  const [chip] = chips();
  if (chip === undefined) throw new Error('no chip');
  return chip;
}

/** The amount line of the report's Net tax tile. */
export const netTax = async () => {
  const section = await within(await report()).findByRole('region', { name: 'CAD' });
  return within(section).getByText('Net tax', { selector: 'p' }).nextElementSibling?.textContent;
};
/** The path and query the app stands on. */
export const address = (app: Pick<ChipApp, 'router'>) => {
  const { pathname, search } = app.router.state.location;
  return `${pathname}${search}`;
};

export const balances = () => screen.findByRole('heading', { name: 'Balances' });
