import { describe, expect, it } from 'vitest';

import { nextSegmentIndex } from '../segment-keys';

describe('nextSegmentIndex', () => {
  it('steps forward and wraps', () => {
    expect(nextSegmentIndex('ArrowRight', 0, 3)).toBe(1);
    expect(nextSegmentIndex('ArrowDown', 2, 3)).toBe(0);
  });

  it('steps back and wraps', () => {
    expect(nextSegmentIndex('ArrowLeft', 1, 3)).toBe(0);
    expect(nextSegmentIndex('ArrowUp', 0, 3)).toBe(2);
  });

  it('jumps with Home and End', () => {
    expect(nextSegmentIndex('Home', 2, 3)).toBe(0);
    expect(nextSegmentIndex('End', 0, 3)).toBe(2);
  });

  it('ignores other keys', () => {
    expect(nextSegmentIndex('a', 0, 3)).toBeNull();
  });
});
