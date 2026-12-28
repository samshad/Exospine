import { describe, expect, it } from 'vitest';

import { fromFirst, keepsStoredBook, newTransfer, otherHalf, transferEnds } from '../..';
import { acc, biz, input, must } from './transfer-fixtures';

describe('otherHalf and fromFirst', () => {
  const [out, into] = must(newTransfer(input()));

  it('finds the half going the other way, whichever half is asked about', () => {
    expect(otherHalf(out, [into, out])).toBe(into);
    expect(otherHalf(into, [out, into])).toBe(out);
  });

  it('is null when the other half is missing or points the same way', () => {
    expect(otherHalf(out, [out])).toBeNull();
    expect(otherHalf(out, [out, { ...into, direction: 'outflow' }])).toBeNull();
  });

  it('puts the outflow (From) half first', () => {
    expect(fromFirst(out, into)).toEqual([out, into]);
    expect(fromFirst(into, out)).toEqual([out, into]);
  });
});

describe('transferEnds (plan 5.1 row 7)', () => {
  const [out, into] = must(newTransfer(input()));

  it('names the outflow From and the inflow To, in either order', () => {
    expect(transferEnds([out, into])).toEqual({ from: out, to: into });
    expect(transferEnds([into, out])).toEqual({ from: out, to: into });
  });

  it('leaves the missing side undefined', () => {
    expect(transferEnds([out])).toEqual({ from: out, to: undefined });
    expect(transferEnds([into])).toEqual({ from: undefined, to: into });
    expect(transferEnds([])).toEqual({ from: undefined, to: undefined });
  });
});

describe('keepsStoredBook', () => {
  const work = biz('work');
  const shop = biz('shop');
  const [out] = must(newTransfer(input({ fromBookId: work.id })));
  const old = acc('chequing', { defaultBookId: work.id });

  it('keeps it when the Account did not change', () => {
    expect(keepsStoredBook(out, old, [old])).toBe(true);
  });

  it('follows the new Account when the Book was only the old Account default', () => {
    const next = acc('savings', { defaultBookId: shop.id });
    expect(keepsStoredBook(out, next, [old, next])).toBe(false);
  });

  it('keeps a Book set by hand when the Account changes', () => {
    const handSet = { ...out, bookId: shop.id };
    const next = acc('savings', { defaultBookId: shop.id });
    expect(keepsStoredBook(handSet, next, [old, next])).toBe(true);
  });
});
