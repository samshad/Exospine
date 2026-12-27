import { describe, expect, it } from 'vitest';
import { remapAccountIds } from '../..';
import { accId } from '../../budgets/__tests__/budget-fixtures';

describe('remapAccountIds', () => {
  const a = accId('a');
  const b = accId('b');
  it('moves each source to its target and keeps each id once', () => {
    expect(remapAccountIds([a, b], [{ from: a, to: b }])).toEqual([b]);
    expect(remapAccountIds([a], [{ from: a, to: b }])).toEqual([b]);
    expect(remapAccountIds([b], [])).toEqual([b]);
  });
});
