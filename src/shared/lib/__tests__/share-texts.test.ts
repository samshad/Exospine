import { describe, expect, it } from 'vitest';

import { biggestSlice, sharePercentText, sliceNameText } from '../share-texts';

describe('share texts', () => {
  it('reads a share above zero that rounds to 0 as "<1%", a whole 0 as "0%"', () => {
    expect(sharePercentText(0, true)).toBe('<1%');
    expect(sharePercentText(0, false)).toBe('0%');
    expect(sharePercentText(34, true)).toBe('34%');
  });

  it('names a part with its amount and share', () => {
    expect(sliceNameText('Other', '$4.00', '<1%')).toBe('Other, $4.00, <1%');
  });

  it('finds the biggest part, the first on a tie, null with none', () => {
    expect(
      biggestSlice([
        { value: 1, k: 'a' },
        { value: 5, k: 'b' },
        { value: 5, k: 'c' },
      ]),
    ).toEqual({
      value: 5,
      k: 'b',
    });
    expect(biggestSlice([])).toBeNull();
  });
});
