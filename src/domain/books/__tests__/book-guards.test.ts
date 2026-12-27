import { describe, expect, it } from 'vitest';
import { checkBookDelete } from '../..';
import { book } from '../../recently-deleted/__tests__/fixtures';

const free = { entries: 0, budgets: 0, loans: 0, taxFilings: 0, deletedItems: 0 };

describe('checkBookDelete', () => {
  it('refuses the Home Book first', () => {
    expect(
      checkBookDelete(book('shop', { isDefault: true }), {
        entries: 3,
        budgets: 0,
        loans: 0,
        taxFilings: 0,
        deletedItems: 1,
      }),
    ).toEqual({
      ok: false,
      error: 'home-book',
    });
  });
  it('refuses a Book with live Entries', () => {
    expect(
      checkBookDelete(book('shop'), {
        entries: 1,
        budgets: 0,
        loans: 0,
        taxFilings: 0,
        deletedItems: 0,
      }),
    ).toEqual({
      ok: false,
      error: 'in-use',
    });
  });
  it('refuses a Book a live Budget uses', () => {
    expect(
      checkBookDelete(book('shop'), {
        entries: 0,
        budgets: 1,
        loans: 0,
        taxFilings: 0,
        deletedItems: 0,
      }),
    ).toEqual({
      ok: false,
      error: 'in-use',
    });
  });
  it('refuses a Book a live Loan uses', () => {
    expect(checkBookDelete(book('shop'), { ...free, loans: 1 })).toEqual({
      ok: false,
      error: 'in-use',
    });
  });
  it('refuses a Book a Recently Deleted item uses', () => {
    expect(
      checkBookDelete(book('shop'), {
        entries: 0,
        budgets: 0,
        loans: 0,
        taxFilings: 0,
        deletedItems: 1,
      }),
    ).toEqual({
      ok: false,
      error: 'in-use',
    });
  });
  it('refuses a Book a Tax Filing names', () => {
    expect(checkBookDelete(book('shop'), { ...free, taxFilings: 1 })).toEqual({
      ok: false,
      error: 'in-use',
    });
  });
  it('allows a free Book', () => {
    expect(checkBookDelete(book('shop'), free)).toEqual({ ok: true, value: true });
  });
});
