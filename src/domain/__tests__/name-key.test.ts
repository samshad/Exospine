import { describe, expect, it } from 'vitest';
import { accountNameKey, findNameClash, nameKey } from '..';

describe('findNameClash', () => {
  const items = [
    { id: 'a', name: 'Visa' },
    { id: 'b', name: 'Cash' },
  ];
  it('finds a twin that differs by case and outer spaces', () => {
    expect(findNameClash('  vISA ', items, null)).toBe(items[0]);
  });
  it('skips the item being edited', () => {
    expect(findNameClash('Visa', items, 'a')).toBeNull();
    expect(findNameClash('Visa', items, 'b')).toBe(items[0]);
  });
  it('returns null when no name matches', () => {
    expect(findNameClash('Visa 2', items, null)).toBeNull();
  });
});

describe('nameKey', () => {
  it('ignores case and outer spaces', () => {
    expect(nameKey('  ViSa ')).toBe('visa');
    expect(nameKey('Visa')).not.toBe(nameKey('Visa 2'));
  });
  it('is what the Account duplicate check uses', () => {
    expect(accountNameKey).toBe(nameKey);
  });
});
