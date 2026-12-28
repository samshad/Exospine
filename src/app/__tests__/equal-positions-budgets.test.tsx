/**
 * A9 (#696, P5): two Books with one stored position group Budgets in id order on Plan and on the
 * Overview Budgets card (m3.4 F5). The id order (bk-aa, bk-zz) differs from the row order
 * (bk-zz first) and the name order (Alpha first).
 */
import type { Statement } from '@/db';
import { bookSeed, testBook } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BookId, BudgetId, CivilDate } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keptStart } from './helpers/kept-start';
import { twiceOn } from './helpers/read-twice';
import { ONBOARDED } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const book = (id: string, name: string) => testBook({ id: id as BookId, name, sortOrder: 5 });
const budget = (name: string, bookId: string, sortOrder: number) =>
  budgetStatement(
    testBudget({
      id: name.toLowerCase() as BudgetId,
      name,
      bookId: bookId as BookId,
      sortOrder,
      startDate: '2026-12-01' as CivilDate,
    }),
  );
const BOOKS: Statement[] = [
  ...ONBOARDED,
  ...bookSeed([book('bk-zz', 'Alpha Books'), book('bk-aa', 'Zulu Books')]),
];

const ONE_EACH: Statement[] = [
  ...BOOKS,
  budget('Tools', 'bk-zz', 0),
  budget('Wages', 'bk-aa', 1),
  budget('Food', 'home', 2),
];

// Stored in neither the expected order nor its reverse; positions interleave the two Books.
const THREE_EACH: Statement[] = [
  ...BOOKS,
  budget('Ads', 'bk-zz', 5),
  budget('Fuel', 'bk-aa', 6),
  budget('Tools', 'bk-zz', 1),
  budget('Rent', 'bk-aa', 4),
  budget('Paper', 'bk-zz', 3),
  budget('Wages', 'bk-aa', 2),
];

const NAMES = /^(Ads|Food|Fuel|Paper|Rent|Tools|Wages)$/;

const twice = twiceOn(ONE_EACH, { advanceTimers: (ms) => vi.advanceTimersByTime(ms) });

const card = async () => within(await screen.findByRole('region', { name: 'Budgets' }));
const texts = (elements: HTMLElement[]) => elements.map((element) => element.textContent);
const headings = (scope: Awaited<ReturnType<typeof card>>) =>
  texts(scope.getAllByRole('heading', { level: 3 }));

describe('Budgets of Books with one stored position', () => {
  it('seeds equal positions, stored zz first', async () => {
    const app = keptStart(ONE_EACH);
    await app.start();
    expect(
      await app.query("SELECT id, sort_order FROM books WHERE id LIKE 'bk-%' ORDER BY rowid"),
    ).toEqual([
      { id: 'bk-zz', sort_order: 5 },
      { id: 'bk-aa', sort_order: 5 },
    ]);
  });

  it('groups Plan by Home, then by Book id', async () => {
    await twice(
      '/plan',
      async () => {
        const main = within(await screen.findByRole('main'));
        await main.findByText('Tools');
        await main.findByText('Wages');
        await main.findByText('Food');
        return main.getAllByRole('heading', { level: 3 }).map((heading) => {
          const group = heading.closest('div');
          if (group === null) throw new Error('heading has no block');
          return [heading.textContent, ...texts(within(group).getAllByText(NAMES))];
        });
      },
      [
        ['Home', 'Food'],
        ['Zulu Books', 'Wages'],
        ['Alpha Books', 'Tools'],
      ],
    );
  });

  it('groups the Overview card by Home, then by Book id', async () => {
    await twice(
      '/overview',
      async () => {
        const region = await card();
        const rows = texts(await region.findAllByText(NAMES));
        return { headings: headings(region), rows };
      },
      { headings: ['Home', 'Zulu Books', 'Alpha Books'], rows: ['Food', 'Wages', 'Tools'] },
    );
  });

  it('takes the five Overview rows in Book id order, then Budget position', async () => {
    await twice(
      '/overview',
      async () => {
        const region = await card();
        const rows = texts(await region.findAllByText(NAMES));
        const more = region.getByRole('link', { name: /more in Plan$/ }).textContent;
        return { headings: headings(region), rows, more };
      },
      {
        headings: ['Zulu Books', 'Alpha Books'],
        rows: ['Wages', 'Rent', 'Fuel', 'Tools', 'Paper'],
        more: '+1 more in Plan',
      },
      THREE_EACH,
    );
  });
});
