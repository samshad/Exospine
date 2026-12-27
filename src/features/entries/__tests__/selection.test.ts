import { type Entry, type ListRow, listRowKey } from '@/domain';
import { describe, expect, it } from 'vitest';

import { normaliseKeys, rangeKeys } from '@/domain';
import { testEntry } from '@/db/testing';

const half = (id: string, direction: 'outflow' | 'inflow'): Entry =>
  testEntry({ id: id as Entry['id'], kind: 'transfer', transferGroup: 'g', direction });
const plain = (id: string): ListRow => ({
  type: 'entry',
  entry: testEntry({ id: id as Entry['id'] }),
});

describe('selection keys', () => {
  it('keys a Transfer by its group whether paired or a lone half', () => {
    const pair: ListRow = { type: 'transfer', from: half('o', 'outflow'), to: half('i', 'inflow') };
    const lone: ListRow = { type: 'entry', entry: half('o', 'outflow') };
    expect(listRowKey(pair)).toBe('transfer:g');
    expect(listRowKey(lone)).toBe('transfer:g');
    expect(listRowKey(plain('a'))).toBe('a');
  });

  it('folds a half selected by id into its Transfer key', () => {
    const pair: ListRow = { type: 'transfer', from: half('o', 'outflow'), to: half('i', 'inflow') };
    expect(normaliseKeys(['o', 'x', 'transfer:g', 'i'], [pair, plain('x')])).toEqual([
      'transfer:g',
      'x',
    ]);
  });

  it('picks the loaded range between two rows, either way round', () => {
    const rows = ['a', 'b', 'c', 'd'].map(plain);
    expect(rangeKeys(rows, 'b', 'd')).toEqual(['b', 'c', 'd']);
    expect(rangeKeys(rows, 'c', 'a')).toEqual(['a', 'b', 'c']);
    expect(rangeKeys(rows, null, 'c')).toEqual(['c']);
  });
});
