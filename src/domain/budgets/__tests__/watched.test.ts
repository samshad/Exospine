import { describe, expect, it } from 'vitest';
import { parseWatched, serializeWatched } from '../..';
import { catId } from './budget-fixtures';

describe('watched Categories text', () => {
  it('round-trips a list of ids', () => {
    const ids = [catId('food'), catId('rent')];
    expect(parseWatched(serializeWatched(ids))).toEqual(ids);
  });
  it('gives no ids for empty or missing text', () => {
    expect(parseWatched(null)).toEqual([]);
    expect(parseWatched('')).toEqual([]);
    expect(serializeWatched([])).toBe('');
  });
  it('drops malformed and repeated ids', () => {
    expect(parseWatched('food,,bad id,food,rent')).toEqual([catId('food'), catId('rent')]);
  });
});
