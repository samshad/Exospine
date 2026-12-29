// What a Restore or Undo says about a lost Budget or Goal link (#700); texts from the spec.
import { describe, expect, it } from 'vitest';

import { entriesRestoredText, withLostLinks } from '../lost-link-text';

describe('entriesRestoredText', () => {
  it.each([
    [1, '1 entry restored'],
    [3, '3 entries restored'],
  ])('for %i says "%s"', (count, text) => {
    expect(entriesRestoredText(count)).toBe(text);
  });
});

describe('withLostLinks: one item came back', () => {
  it.each([
    ['the Budget', { budget: 1, goal: 0 }, 'Its link to the budget was removed.'],
    ['the Goal', { budget: 0, goal: 1 }, 'Its link to the goal was removed.'],
    ['both', { budget: 1, goal: 1 }, 'Its links to the budget and the goal were removed.'],
  ])('lost %s', (_name, lost, sentence) => {
    expect(withLostLinks('Entry restored', 1, lost)).toBe(`Entry restored. ${sentence}`);
  });

  it('says the whole message for a Transfer and for an Undo of one', () => {
    expect(withLostLinks('Transfer restored', 1, { budget: 0, goal: 1 })).toBe(
      'Transfer restored. Its link to the goal was removed.',
    );
    expect(withLostLinks(entriesRestoredText(1), 1, { budget: 0, goal: 1 })).toBe(
      '1 entry restored. Its link to the goal was removed.',
    );
  });
});

describe('withLostLinks: two or more came back', () => {
  it.each([
    [{ budget: 1, goal: 0 }, 'The link to a budget was removed from 1 entry.'],
    [{ budget: 3, goal: 0 }, 'The link to a budget was removed from 3 entries.'],
    [{ budget: 0, goal: 1 }, 'The link to a goal was removed from 1 entry.'],
    [{ budget: 0, goal: 3 }, 'The link to a goal was removed from 3 entries.'],
    [
      { budget: 1, goal: 3 },
      'The link to a budget was removed from 1 entry. The link to a goal was removed from 3 entries.',
    ],
    [
      { budget: 3, goal: 1 },
      'The link to a budget was removed from 3 entries. The link to a goal was removed from 1 entry.',
    ],
    [
      { budget: 1, goal: 1 },
      'The link to a budget was removed from 1 entry. The link to a goal was removed from 1 entry.',
    ],
  ])('%j', (lost, sentences) => {
    expect(withLostLinks('3 entries restored', 3, lost)).toBe(`3 entries restored. ${sentences}`);
  });

  it('counts by what came back, not by what was lost: two items, one loss', () => {
    expect(withLostLinks('2 entries restored', 2, { budget: 0, goal: 1 })).toBe(
      '2 entries restored. The link to a goal was removed from 1 entry.',
    );
  });
});

describe('withLostLinks: nothing lost', () => {
  it.each([1, 3])('leaves the message as it was, with %i back', (back) => {
    expect(withLostLinks('Entry restored', back, undefined)).toBe('Entry restored');
  });
});
