/** Which tax payments belong to no filed period, per currency (#706). */
import { type CurrencyCode, type TaxFilingId, type TotalAmount } from '@/domain';
import { describe, expect, it } from 'vitest';

import { unfiledPaid } from '../model/unfiled-payments';

type Group = [string | null, [string, TotalAmount][]];

const sums = (groups: Group[], live: string[] = []) =>
  unfiledPaid(
    new Map(
      groups.map(([id, list]) => [
        id as TaxFilingId | null,
        list.map(([currency, paid]) => ({ currency: currency as CurrencyCode, paid })),
      ]),
    ),
    live.map((id) => ({ id: id as TaxFilingId })),
  ).map(({ currency, amount }) => [currency, amount]);

describe('unfiledPaid', () => {
  it('is empty with no payments, and with payments of live filings only', () => {
    expect(sums([])).toEqual([]);
    expect(sums([['q1', [['CAD', 12000]]]], ['q1'])).toEqual([]);
  });

  it('adds the filings that are gone and the rows with no filing, currencies in code order', () => {
    const groups: Group[] = [
      [null, [['USD', 500]]],
      [
        'gone',
        [
          ['CAD', 12000],
          ['USD', 100],
        ],
      ],
      ['live', [['CAD', 9000]]],
    ];
    expect(sums(groups, ['live'])).toEqual([
      ['CAD', 12000],
      ['USD', 600],
    ]);
  });

  it('does not let a refund of one period hide the payment of another', () => {
    expect(
      sums([
        ['gone-1', [['CAD', 12000]]],
        ['gone-2', [['CAD', -20000]]],
        [null, [['CAD', -100]]],
        ['gone-3', [['CAD', 0]]],
      ]),
    ).toEqual([['CAD', 12000]]);
  });

  it('leaves out the refund sum of the rows with no filing, not their payments (#700)', () => {
    expect(
      sums([
        [
          null,
          [
            ['CAD', 12000],
            ['CAD', -20000],
          ],
        ],
      ]),
    ).toEqual([['CAD', 12000]]);
  });

  it('shows nothing where nothing was paid on balance', () => {
    expect(
      sums([
        ['gone', [['CAD', -100]]],
        [null, [['USD', 0]]],
      ]),
    ).toEqual([]);
  });

  it('is too large when a part is, or the sum is', () => {
    const max = Number.MAX_SAFE_INTEGER;
    expect(sums([['a', [['CAD', 'too-large']]]])).toEqual([['CAD', 'too-large']]);
    expect(
      sums([
        ['a', [['CAD', max]]],
        ['b', [['CAD', max]]],
      ]),
    ).toEqual([['CAD', 'too-large']]);
  });
});
