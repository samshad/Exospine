import { describe, expect, it } from 'vitest';

import { hasIdShape } from '../id-shape';

describe('hasIdShape', () => {
  it.each(['a', 'cat-1', 'A_b-9', 'x'.repeat(64)])('accepts %s', (text) => {
    expect(hasIdShape(text)).toBe(true);
  });
  it.each(['', 'a b', 'é', 'x'.repeat(65), 'a/b'])('rejects %j', (text) => {
    expect(hasIdShape(text)).toBe(false);
  });
});
