import { describe, expect, it } from 'vitest';

import {
  type CategoryId,
  type Entry,
  entryDefaults,
  HOME_BOOK_ID,
  minorUnits,
  parseEntryId,
  standardToTransfer,
  type TransferInput,
  utcMillis,
} from '../..';
import { day, EUR, standardEntry, USD } from '../../__tests__/standard-entry-fixtures';
import { acc, biz, from, input, must, to } from './transfer-fixtures';

const entryOn = (accountId: string, over: Partial<Entry> = {}): Entry =>
  standardEntry({
    id: must(parseEntryId('keep-1')),
    accountId: from.id === accountId ? from.id : to.id,
    categoryId: 'cat-1' as CategoryId,
    subcategoryId: 'sub-1' as CategoryId,
    equivalentAmount: must(minorUnits(700)),
    equivalentCurrency: EUR,
    createdAt: utcMillis(1_000),
    ...over,
  });

const convert = (entry: Entry, over: Partial<TransferInput> = {}) => {
  const { id: _unused, ...rest } = input({ now: utcMillis(9_000), ...over });
  return standardToTransfer(entry, rest);
};

describe('standardToTransfer', () => {
  it('keeps an outflow as the From half and makes the To half on the other Account', () => {
    const entry = entryOn('chequing', { direction: 'outflow' });
    const [out, into] = must(convert(entry));
    expect(out.id).toBe(entry.id);
    expect(out.createdAt).toBe(utcMillis(1_000));
    expect(out.updatedAt).toBe(utcMillis(9_000));
    expect([out.accountId, out.direction, out.kind]).toEqual([from.id, 'outflow', 'transfer']);
    expect([into.id, into.accountId, into.direction]).toEqual(['in-1', to.id, 'inflow']);
    expect(out.transferGroup).toBe('group-1');
    expect(into.transferGroup).toBe('group-1');
    expect(into.createdAt).toBe(utcMillis(9_000));
  });

  it('keeps an inflow as the To half and makes the From half on the other Account', () => {
    const entry = entryOn('savings', { direction: 'inflow' });
    const [out, into] = must(convert(entry));
    expect(into.id).toBe(entry.id);
    expect([into.accountId, into.direction]).toEqual([to.id, 'inflow']);
    expect([out.id, out.accountId, out.direction]).toEqual(['in-1', from.id, 'outflow']);
  });

  it('clears Category, Subcategory, tax and Equivalent on the kept half', () => {
    const [out] = must(
      convert(
        entryOn('chequing', {
          direction: 'outflow',
          taxRateId: 'tax-1',
          taxLabel: 'HST',
          taxAmount: must(minorUnits(50)),
        }),
      ),
    );
    expect(out.categoryId).toBeNull();
    expect(out.subcategoryId).toBeNull();
    expect([out.equivalentAmount, out.equivalentCurrency]).toEqual([null, null]);
    expect([out.taxRateId, out.taxLabel, out.taxAmount]).toEqual([null, null, null]);
  });

  it('clears the Budget links on the kept half (a Transfer never counts, story 66)', () => {
    const [out] = must(
      convert(
        entryOn('chequing', {
          direction: 'outflow',
          manualBudgetId: 'trip',
          excludedBudgetIds: ['auto-1'],
        }),
      ),
    );
    expect([out.manualBudgetId, out.excludedBudgetIds]).toEqual([null, []]);
  });

  it('writes the form fields to both halves', () => {
    const [out, into] = must(convert(entryOn('chequing', { direction: 'outflow' })));
    for (const half of [out, into]) {
      expect([half.amount, half.currency, half.title, half.note]).toEqual([
        5000,
        USD,
        'Rent pot',
        'Monthly',
      ]);
      expect([half.occurredOn, half.timeOfDay]).toEqual([day('2026-12-12'), 3600]);
    }
  });

  it('gives both halves, the kept one too, the new-Entry Book of their own Account', () => {
    const work = biz('work');
    const side = biz('side');
    const entry = entryOn('chequing', { direction: 'outflow', bookId: HOME_BOOK_ID });
    const [out, into] = must(
      convert(entry, {
        from: acc('chequing', { defaultBookId: work.id }),
        to: acc('savings', { defaultBookId: side.id }),
        books: [work, side],
      }),
    );
    expect(out.bookId).toBe(work.id);
    expect(into.bookId).toBe(side.id);
  });

  it('lets a Book in the input win', () => {
    const work = biz('work');
    const [out] = must(
      convert(entryOn('chequing', { direction: 'outflow' }), { fromBookId: work.id }),
    );
    expect(out.bookId).toBe(work.id);
  });

  it('refuses when the kept half is not on the Entry’s own Account', () => {
    const result = convert(entryOn('chequing', { direction: 'outflow' }), { from: to, to: from });
    expect(result).toEqual({ ok: false, error: ['from-missing'] });
  });

  it.each(['scheduled', 'skipped'] as const)(
    'refuses a %s Entry, in both directions, before anything else',
    (status) => {
      const refused = { ok: false, error: ['not-posted'] };
      expect(convert(entryOn('chequing', { direction: 'outflow', status }))).toEqual(refused);
      expect(convert(entryOn('savings', { direction: 'inflow', status }))).toEqual(refused);
      // Nothing chosen yet: still the one problem.
      expect(convert(entryOn('chequing', { status }), { from: null, to: null })).toEqual(refused);
    },
  );

  it.each(['outflow', 'inflow'] as const)(
    'gives a posted %s with no series these two halves, whole',
    (direction) => {
      const outflow = direction === 'outflow';
      const entry = entryOn(outflow ? 'chequing' : 'savings', { direction });
      const shared = {
        kind: 'transfer',
        amount: 5000,
        currency: USD,
        occurredOn: day('2026-12-12'),
        timeOfDay: 3600,
        title: 'Rent pot',
        note: 'Monthly',
        bookId: HOME_BOOK_ID,
        transferGroup: 'group-1',
        updatedAt: utcMillis(9_000),
      } as const;
      const kept = {
        ...entry,
        ...shared,
        categoryId: null,
        subcategoryId: null,
        equivalentAmount: null,
        equivalentCurrency: null,
      };
      const made = {
        ...entryDefaults(utcMillis(9_000)),
        ...shared,
        id: 'in-1',
        accountId: outflow ? to.id : from.id,
        categoryId: null,
        subcategoryId: null,
        direction: outflow ? 'inflow' : 'outflow',
        status: 'posted',
      };
      expect(must(convert(entry))).toStrictEqual(outflow ? [kept, made] : [made, kept]);
    },
  );

  it.each(['outflow', 'inflow'] as const)(
    'puts both halves of a paid Series %s in its Series, its next occurrence made',
    (direction) => {
      const series = { seriesId: 'series-1' as Entry['seriesId'], nextOccurrenceCreated: true };
      const account = direction === 'outflow' ? 'chequing' : 'savings';
      const halves = must(convert(entryOn(account, { direction, ...series })));
      for (const half of halves) expect(half).toMatchObject(series);
    },
  );

  it('reports the usual Transfer problems', () => {
    const entry = entryOn('chequing', { direction: 'outflow' });
    expect(convert(entry, { to: null })).toEqual({ ok: false, error: ['to-missing'] });
    expect(convert(entry, { to: acc('euro', { currency: EUR }) })).toEqual({
      ok: false,
      error: ['currency-mismatch'],
    });
    expect(convert(entry, { to: acc('savings', { isClosed: true }) })).toEqual({
      ok: false,
      error: ['account-closed'],
    });
  });
});
