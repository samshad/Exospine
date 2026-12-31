import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearHistorySessions, historySession } from '../history-session';

const PREFIXES = [
  'entries-filter:',
  'overview-cash-flow:',
  'reports-ledger:',
  'reports-summary:',
  'reports-account-year:',
  'reports-category:',
  'reports-tax:',
  'reports-custom:',
  'calendar-day:',
  'entry-amount:',
  'page-place:',
];

beforeEach(() => {
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('clearHistorySessions', () => {
  it('removes the parts of every listed prefix and keeps any other key', () => {
    for (const prefix of PREFIXES) {
      window.sessionStorage.setItem(`${prefix}k1`, 'words');
      window.sessionStorage.setItem(`${prefix}k2`, 'words');
    }
    window.sessionStorage.setItem('someone-else:x', 'theirs');

    clearHistorySessions();

    expect(Object.keys(window.sessionStorage)).toEqual(['someone-else:x']);
  });

  it('skips a blocked store', () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => {
      clearHistorySessions();
    }).not.toThrow();
  });
});

describe('sealHistorySessions', () => {
  it('empties the parts and makes every later write store nothing', async () => {
    // The seal lasts until the page loads again, so this test takes its own copy of the module.
    vi.resetModules();
    const fresh = await import('../history-session');
    const store = fresh.historySession({
      prefix: 'entries-filter:',
      isValue: (value: unknown): value is string => typeof value === 'string',
      empty: '',
      isEmpty: (value) => value === '',
    });
    store.write('k1', 'therapist');
    expect(store.read('k1')).toBe('therapist');

    fresh.sealHistorySessions();
    expect(store.read('k1')).toBe('');
    store.write('k1', 'therapist');

    expect(window.sessionStorage.length).toBe(0);
  });

  it('leaves a page that was not sealed writing as before', () => {
    const store = historySession({
      prefix: 'entries-filter:',
      isValue: (value: unknown): value is string => typeof value === 'string',
      empty: '',
      isEmpty: (value) => value === '',
    });
    clearHistorySessions();
    store.write('k1', 'salary');
    expect(store.read('k1')).toBe('salary');
  });
});
