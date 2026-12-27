import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forgetEntryAmount, heldEntryAmount, holdEntryAmount } from '../entry-amount';
import { clearHistorySessions } from '../history-session';

beforeEach(() => {
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('holdEntryAmount and heldEntryAmount', () => {
  it('holds an amount and reads it back through the router state', () => {
    const state = holdEntryAmount(5000);
    expect(state.amountKey).toEqual(expect.any(String));
    expect(heldEntryAmount(state)).toBe(5000);
  });

  it('writes nothing with no amount', () => {
    expect(holdEntryAmount(undefined)).toEqual({});
    expect(window.sessionStorage).toHaveLength(0);
  });

  it('reads nothing from a state without a key', () => {
    holdEntryAmount(5000);
    for (const state of [null, undefined, 'amountKey', {}, { amountKey: 5 }, { amountKey: 'no' }])
      expect(heldEntryAmount(state)).toBeUndefined();
  });

  it.each([
    ['zero', '0'],
    ['a negative number', '-5'],
    ['a fraction', '1.5'],
    ['an empty text', ''],
    ['other text', '"5000"'],
  ])('reads a stored %s as no amount', (_name, stored) => {
    const { amountKey = '' } = holdEntryAmount(5000);
    window.sessionStorage.setItem(`entry-amount:${amountKey}`, stored);
    expect(heldEntryAmount({ amountKey })).toBeUndefined();
  });

  it('leaves no amount and no error when the store refuses the write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    const state = holdEntryAmount(5000);
    expect(heldEntryAmount(state)).toBeUndefined();
  });

  it('forgets one amount and leaves the others', () => {
    const saved = holdEntryAmount(5000);
    const other = holdEntryAmount(1000);
    forgetEntryAmount(saved);
    expect(heldEntryAmount(saved)).toBeUndefined();
    expect(heldEntryAmount(other)).toBe(1000);
    expect(window.sessionStorage).toHaveLength(1);
  });

  it('forgets nothing from a state without a key', () => {
    const state = holdEntryAmount(5000);
    for (const other of [null, undefined, 'amountKey', {}, { amountKey: 5 }])
      forgetEntryAmount(other);
    expect(heldEntryAmount(state)).toBe(5000);
  });

  it('is emptied by clearHistorySessions', () => {
    const state = holdEntryAmount(5000);
    clearHistorySessions();
    expect(heldEntryAmount(state)).toBeUndefined();
    expect(window.sessionStorage).toHaveLength(0);
  });
});
