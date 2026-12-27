import { describe, expect, it } from 'vitest';
import {
  countedLabel,
  LOANS_USAGE_LABEL,
  SAVED_TITLES_USAGE_LABEL,
  usageMessage,
  type UsageLabel,
} from '..';

type Key = 'entries' | 'budgets';
const LABELS: readonly UsageLabel<Key>[] = [
  { check: 'entries', singular: 'entry', plural: 'entries' },
  { check: 'budgets', singular: 'budget', plural: 'budgets' },
];

describe('usageMessage', () => {
  it('uses the singular and "uses" for one', () => {
    expect(usageMessage({ entries: 1 }, LABELS)).toBe('1 entry uses it.');
  });
  it('uses the plural and "use" for many', () => {
    expect(usageMessage({ entries: 12 }, LABELS)).toBe('12 entries use it.');
  });
  it('lists counts in label order, joins the last with "and", and says "use" for several', () => {
    expect(usageMessage({ budgets: 1, entries: 3 }, LABELS)).toBe('3 entries and 1 budget use it.');
    expect(usageMessage({ budgets: 2, entries: 1 }, LABELS)).toBe('1 entry and 2 budgets use it.');
    expect(usageMessage({ budgets: 1, entries: 1 }, LABELS)).toBe('1 entry and 1 budget use it.');
    expect(usageMessage({ entries: 3, budgets: 1, loans: 1 }, [...LABELS, LOANS_USAGE_LABEL])).toBe(
      '3 entries, 1 budget and 1 loan use it.',
    );
  });
  it('leaves out zero counts and gives an empty text for none', () => {
    expect(usageMessage({ entries: 0, budgets: 2 }, LABELS)).toBe('2 budgets use it.');
    expect(usageMessage({ entries: 0 }, LABELS)).toBe('');
    expect(usageMessage({}, LABELS)).toBe('');
  });
});

describe('LOANS_USAGE_LABEL', () => {
  it('words one loan and many loans', () => {
    expect(usageMessage({ loans: 1 }, [LOANS_USAGE_LABEL])).toBe('1 loan uses it.');
    expect(usageMessage({ loans: 3 }, [LOANS_USAGE_LABEL])).toBe('3 loans use it.');
  });
});

describe('countedLabel', () => {
  it('picks the singular for one and the plural otherwise', () => {
    expect(countedLabel(1, SAVED_TITLES_USAGE_LABEL)).toBe('1 Saved Title');
    expect(countedLabel(0, SAVED_TITLES_USAGE_LABEL)).toBe('0 Saved Titles');
    expect(countedLabel(3, SAVED_TITLES_USAGE_LABEL)).toBe('3 Saved Titles');
  });
});
