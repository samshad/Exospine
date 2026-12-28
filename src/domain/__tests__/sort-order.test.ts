import { describe, expect, it } from 'vitest';

import { bySortOrder } from '..';

const rows = [
  { id: 'c', sortOrder: 1 },
  { id: 'a', sortOrder: 2 },
  { id: 'b', sortOrder: 1 },
  { id: 'd', sortOrder: 0 },
];
const ids = (list: typeof rows) => [...list].sort(bySortOrder).map((r) => r.id);

describe('bySortOrder (plan 5.1 row 8)', () => {
  it('orders by position, and equal positions by id, whatever order they come in', () => {
    expect(ids(rows)).toEqual(['d', 'b', 'c', 'a']);
    expect(ids([...rows].reverse())).toEqual(['d', 'b', 'c', 'a']);
  });
});
