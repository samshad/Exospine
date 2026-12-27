import { describe, expect, it } from 'vitest';

import { nothingChangedText, skipLine, skipLines } from '../bulk-texts';

describe('skip lines (D16, D17)', () => {
  it('uses the singular for one and the plural otherwise', () => {
    expect(skipLine({ reason: 'closed', count: 1 })).toBe('1 entry on a closed account skipped.');
    expect(skipLine({ reason: 'closed', count: 3 })).toBe('3 entries on a closed account skipped.');
    expect(skipLine({ reason: 'transfer', count: 1 })).toBe('1 transfer skipped.');
    expect(skipLine({ reason: 'balance-correction', count: 2 })).toBe(
      '2 balance corrections skipped.',
    );
    expect(skipLine({ reason: 'not-closed', count: 1 })).toBe(
      '1 entry not on a closed account skipped.',
    );
    expect(skipLine({ reason: 'changed', count: 4 })).toBe('4 entries changed since skipped.');
  });

  it('names entries that are not paid', () => {
    expect(skipLine({ reason: 'not-paid', count: 1 })).toBe('1 entry that is not paid skipped.');
    expect(skipLine({ reason: 'not-paid', count: 2 })).toBe('2 entries that are not paid skipped.');
  });

  it('joins several groups and is empty for none', () => {
    expect(
      skipLines([
        { reason: 'closed', count: 1 },
        { reason: 'changed', count: 2 },
      ]),
    ).toBe('1 entry on a closed account skipped. 2 entries changed since skipped.');
    expect(skipLines([])).toBe('');
  });
});

describe('nothing eligible (D16)', () => {
  it('puts the skip lines after "Nothing changed."', () => {
    expect(nothingChangedText([{ reason: 'transfer', count: 1 }])).toBe(
      'Nothing changed. 1 transfer skipped.',
    );
  });
});
