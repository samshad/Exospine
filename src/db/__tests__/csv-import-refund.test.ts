/** Issue #1035 + R35: in a bank file without a Kind column, money coming in under the name of a
 * bill is a refund of that bill, in the preview (`buildImportPlan`) and the save alike. */
import { type CurrencyCode, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { createCategoryStatement, listCategories } from '../repositories/categories-repository';
import { openApp } from './csv-import-setup';
import {
  BUILT_IN,
  expectNoNewCategories,
  FULL,
  landed,
  makeCategory,
  OLD,
} from './csv-import-utilities-setup';

const CAD = 'CAD' as CurrencyCode;
const HEAD = 'Date,Description,Amount,Category';
const refundRow = (name: string) => `2026-03-03,Utility refund,40.00,${name}`;
const BILL_ROW = '2026-03-03,Electric bill,-62.30,Utilities';
const LATER_REFUND_ROW = '2026-03-04,Utility refund,40.00,Utilities';

const refund = { direction: 'inflow', amount: 4000 };
const inBuiltIn = { id: BUILT_IN, name: 'Bills and Utilities', kind: 'expense' };

const own = (kind: 'expense' | 'income', sortOrder = 90) => ({
  ...makeCategory(`own-util-${kind}`, 'Utilities', kind),
  sortOrder,
});

interface Expected {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly direction: string;
  readonly amount: number;
  readonly date: string;
}

/** Holds the preview and then the saved Entries against the same expected Category ids. */
async function importAndCheck(
  seed: readonly Statement[],
  rows: readonly string[],
  expected: readonly Expected[],
) {
  const app = await openApp(seed);
  const before = await listCategories(app.client);
  const plan = app.planAuto([HEAD, ...rows].join('\n'));

  expectNoNewCategories(plan);
  expect(plan.entriesToSave.map((e) => e.categoryId)).toEqual(expected.map((e) => e.id));
  await app.save(plan);

  const ids = (await app.stored()).map((s) => s.id);
  expect(ids).toHaveLength(expected.length);
  const after = await landed(app, ids);
  for (const entry of expected) {
    expect(after.entries.filter((e) => e.direction === entry.direction)).toMatchObject([entry]);
  }
  expect(await listCategories(app.client)).toEqual(before);
}

describe('Issue #1035: a refund in a bank file without a Kind column', () => {
  it.each([FULL, OLD])(
    'with $list, a refund named "$otherName" lands in the built-in "$name"',
    async ({ seed, name, otherName }) => {
      await importAndCheck(
        seed(CAD),
        [refundRow(otherName)],
        [{ ...refund, id: BUILT_IN, name, kind: 'expense', date: '2026-03-03' }],
      );
    },
  );

  it.each(['expense', 'income'] as const)(
    'lands in the user\'s own %s "Utilities" rather than the built-in one',
    async (kind) => {
      await importAndCheck(
        [...FULL.seed(CAD), createCategoryStatement(own(kind), utcMillis(1))],
        [refundRow('Utilities')],
        [{ ...refund, id: `own-util-${kind}`, name: 'Utilities', kind, date: '2026-03-03' }],
      );
    },
  );

  it.each([
    { first: 'expense', second: 'income' },
    { first: 'income', second: 'expense' },
  ] as const)(
    'lands in the own Income "Utilities" when the own $first one comes before the $second one',
    async ({ first, second }) => {
      await importAndCheck(
        [
          ...FULL.seed(CAD),
          createCategoryStatement(own(first, 90), utcMillis(1)),
          createCategoryStatement(own(second, 91), utcMillis(2)),
        ],
        [refundRow('Utilities')],
        [
          {
            ...refund,
            id: 'own-util-income',
            name: 'Utilities',
            kind: 'income',
            date: '2026-03-03',
          },
        ],
      );
    },
  );

  const bill = {
    ...inBuiltIn,
    direction: 'outflow',
    amount: 6230,
    date: '2026-03-03',
  };
  const laterRefund = { ...inBuiltIn, ...refund, date: '2026-03-04' };

  it.each([
    { order: 'bill first', rows: [BILL_ROW, LATER_REFUND_ROW], expected: [bill, laterRefund] },
    { order: 'refund first', rows: [LATER_REFUND_ROW, BILL_ROW], expected: [laterRefund, bill] },
  ])(
    'keeps a bill and its refund together in the built-in Category, $order',
    async ({ rows, expected }) => {
      await importAndCheck(FULL.seed(CAD), rows, expected);
    },
  );
});
