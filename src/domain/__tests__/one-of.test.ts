import { describe, expect, it } from 'vitest';
import { oneOf } from '..';

describe('oneOf', () => {
  const modes = ['a', 'b'] as const;

  it('returns the matching option', () => {
    expect(oneOf(modes, 'b')).toBe('b');
  });

  it('returns null for unknown text', () => {
    expect(oneOf(modes, 'c')).toBeNull();
  });

  it('returns null for empty, null and undefined', () => {
    expect(oneOf(modes, '')).toBeNull();
    expect(oneOf(modes, null)).toBeNull();
    expect(oneOf(modes, undefined)).toBeNull();
  });

  it('compares numbers strictly', () => {
    expect(oneOf([7, 15, 30], 15)).toBe(15);
    expect(oneOf([7, 15, 30], '15')).toBeNull();
  });
});
