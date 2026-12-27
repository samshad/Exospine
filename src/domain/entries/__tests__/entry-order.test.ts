import { describe, expect, it } from 'vitest';
import { compareEntriesForList, entryCursorOf, parseEntryId, utcMillis, type Entry } from '../..';
import { day, standardEntry } from '../../__tests__/standard-entry-fixtures';

function e(id: string, over: Partial<Entry>): Entry {
  const parsed = parseEntryId(id);
  if (!parsed.ok) throw new Error('fixture');
  return standardEntry({ id: parsed.value, ...over });
}

describe('compareEntriesForList', () => {
  it('lists newest date first, then latest time, untimed after timed, then newest created, then id', () => {
    const list = [
      e('a', { occurredOn: day('2026-12-10') }),
      e('b', { occurredOn: day('2026-12-12'), timeOfDay: null, createdAt: utcMillis(5) }),
      e('c', { occurredOn: day('2026-12-12'), timeOfDay: 3600 }),
      e('d', { occurredOn: day('2026-12-12'), timeOfDay: 7200 }),
      e('e', { occurredOn: day('2026-12-12'), timeOfDay: null, createdAt: utcMillis(9) }),
      e('f', { occurredOn: day('2026-12-12'), timeOfDay: null, createdAt: utcMillis(9) }),
      e('g', { occurredOn: day('2026-12-12'), timeOfDay: 0 }),
    ];
    const sorted = [...list].sort(compareEntriesForList).map((x) => x.id);
    expect(sorted).toEqual(['d', 'c', 'g', 'f', 'e', 'b', 'a']);
  });

  it('is zero for the same Entry and antisymmetric', () => {
    const x = e('x', {});
    const y = e('y', {});
    expect(compareEntriesForList(x, x)).toBe(0);
    expect(Math.sign(compareEntriesForList(x, y))).toBe(-Math.sign(compareEntriesForList(y, x)));
  });
});

describe('entryCursorOf', () => {
  it('uses -1 as the time key of an untimed Entry', () => {
    expect(entryCursorOf(e('x', {})).timeKey).toBe(-1);
    expect(entryCursorOf(e('x', { timeOfDay: 0 })).timeKey).toBe(0);
    expect(entryCursorOf(e('x', {}))).toMatchObject({ id: 'x', createdAt: 1_000 });
  });
});
