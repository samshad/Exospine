import { describe, expect, it } from 'vitest';

import {
  HOME_BOOK_ID,
  minorUnits,
  newTransfer,
  NOTE_MAX,
  TITLE_MAX,
  transferSources,
  transferTargets,
  type TransferInput,
} from '../..';
import { EUR, USD } from '../../__tests__/standard-entry-fixtures';

import { acc, biz, from, input, must, to } from './transfer-fixtures';

describe('newTransfer', () => {
  it('writes an out half on From and an in half on To, sharing everything else', () => {
    const [out, into] = must(newTransfer(input()));
    expect(out).toMatchObject({
      id: 'out-1',
      accountId: 'chequing',
      kind: 'transfer',
      direction: 'outflow',
      amount: 5000,
      currency: USD,
      categoryId: null,
      status: 'posted',
    });
    expect(into).toMatchObject({ id: 'in-1', accountId: 'savings', direction: 'inflow' });
    for (const key of [
      'transferGroup',
      'occurredOn',
      'timeOfDay',
      'createdAt',
      'updatedAt',
      'title',
      'note',
      'amount',
      'currency',
    ] as const) {
      expect(out[key]).toEqual(into[key]);
    }
    expect(out.transferGroup).toBe('group-1');
    expect(out.createdAt).toBe(7_000);
  });

  it('uses the Book chosen for a half over the Account rule', () => {
    const work = biz('work');
    const [out, into] = must(
      newTransfer(input({ fromBookId: work.id, toBookId: HOME_BOOK_ID, books: [work] })),
    );
    expect([out.bookId, into.bookId]).toEqual([work.id, HOME_BOOK_ID]);
  });

  it('gives each half the new-Entry Book of its own Account', () => {
    const work = biz('work');
    const side = biz('side');
    const [out, into] = must(
      newTransfer(
        input({
          from: acc('chequing', { defaultBookId: work.id }),
          to: acc('savings', { defaultBookId: null }),
          books: [work, side],
          viewedBook: side,
        }),
      ),
    );
    expect(out.bookId).toBe(work.id);
    expect(into.bookId).toBe(side.id);
  });

  it('falls back to Home when no default or viewed Book is active', () => {
    const [out, into] = must(newTransfer(input()));
    expect(out.bookId).toBe(HOME_BOOK_ID);
    expect(into.bookId).toBe(HOME_BOOK_ID);
  });

  const problems = (over: Partial<TransferInput>) => {
    const result = newTransfer(input(over));
    return result.ok ? [] : result.error;
  };

  it('refuses a missing From or To', () => {
    expect(problems({ from: null })).toEqual(['from-missing']);
    expect(problems({ to: null })).toEqual(['to-missing']);
  });

  it('refuses the same Account on both sides', () => {
    expect(problems({ to: from })).toEqual(['same-account']);
  });

  it('refuses Accounts in different currencies', () => {
    expect(problems({ to: acc('euro', { currency: EUR }) })).toEqual(['currency-mismatch']);
  });

  it('refuses a Closed Account on either side', () => {
    expect(problems({ from: acc('chequing', { isClosed: true }) })).toEqual(['account-closed']);
    expect(problems({ to: acc('savings', { isClosed: true }) })).toEqual(['account-closed']);
  });

  it('refuses an amount of zero', () => {
    expect(problems({ amount: { amount: must(minorUnits(0)), currency: USD } })).toEqual([
      'amount-not-positive',
    ]);
  });

  it('refuses a title or note that is too long', () => {
    expect(problems({ title: 'x'.repeat(TITLE_MAX + 1) })).toEqual(['title-too-long']);
    expect(problems({ note: 'x'.repeat(NOTE_MAX + 1) })).toEqual(['note-too-long']);
  });
});

describe('transferTargets', () => {
  it('lists open Accounts in From’s currency, never From itself', () => {
    const all = [
      from,
      to,
      acc('euro', { currency: EUR }),
      acc('old', { isClosed: true }),
      acc('wallet'),
    ];
    expect(transferTargets(from, all).map((a) => a.id)).toEqual(['savings', 'wallet']);
  });

  it('is empty when no other open Account shares the currency', () => {
    expect(transferTargets(from, [from, acc('euro', { currency: EUR })])).toEqual([]);
  });
});

describe('transferSources', () => {
  it('lists open Accounts in To’s currency, never To itself', () => {
    const all = [from, to, acc('euro', { currency: EUR }), acc('old', { isClosed: true })];
    expect(transferSources(to, all).map((a) => a.id)).toEqual(['chequing']);
  });
});
