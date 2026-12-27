import { describe, expect, it } from 'vitest';

import { firstErrorFocus, layPatches, sectionsForForm } from '../model/sections/section-run';
import type { SectionForms, SectionSlot } from '../model/sections/section-model';

const at = (id: string, slot: SectionSlot, row: number, place: number, forms: SectionForms) => ({
  id,
  slot,
  row,
  place,
  forms,
});

describe('sectionsForForm', () => {
  it('orders sections by slot, row and place, whatever the list order', () => {
    const list = [
      at('last', 'beforeFooter', 16, 0, 'both'),
      at('more', 'moreOptions', 15, 0, 'entry'),
      at('details-b', 'details', 12, 0, 'entry'),
      at('details-late', 'details', 11, 2, 'both'),
      at('details-early', 'details', 11, 1, 'entry'),
      at('after', 'afterAmount', 3, 0, 'entry'),
      at('context', 'context', 2, 0, 'both'),
    ];
    const ids = (form: 'entry' | 'transfer') => sectionsForForm(list, form).map((s) => s.id);
    expect(ids('entry')).toEqual([
      'context',
      'after',
      'details-early',
      'details-late',
      'details-b',
      'more',
      'last',
    ]);
    expect(ids('transfer')).toEqual(['context', 'details-late', 'last']);
    expect(list.map((s) => s.id)[0]).toBe('last');
  });
});

describe('firstErrorFocus', () => {
  const core = (key: string, row: number, failed: boolean) => ({ key, row, failed });
  const sec = (id: string, row: number, place: number, failed: boolean) => ({
    id,
    row,
    place,
    failed,
  });

  it('focuses the lowest row first, core before a section on the same row', () => {
    expect(
      firstErrorFocus(
        [core('account', 7, true), core('amount', 3, true)],
        [sec('equivalent', 3, 0, true), sec('link', 11, 0, true)],
      ),
    ).toBe('amount');
    expect(firstErrorFocus([core('account', 7, true)], [sec('equivalent', 3, 0, true)])).toBe(
      'equivalent',
    );
    expect(
      firstErrorFocus([core('to', 3, true), core('from', 3, true)], [sec('s', 3, 0, true)]),
    ).toBe('to');
    expect(firstErrorFocus([], [sec('b', 11, 1, true), sec('a', 11, 0, true)])).toBe('a');
  });

  it('skips what passed and gives null when nothing failed', () => {
    expect(firstErrorFocus([core('amount', 3, false)], [sec('note', 15, 0, true)])).toBe('note');
    expect(firstErrorFocus([core('amount', 3, false)], [sec('note', 15, 0, false)])).toBeNull();
  });
});

describe('layPatches', () => {
  it('lays patches in order, a later one winning a field', () => {
    const entry = { title: 'a', note: 'x' } as never;
    expect(layPatches(entry, [{ note: 'y' }, { note: 'z', title: 'b' }])).toEqual({
      title: 'b',
      note: 'z',
    });
    expect(layPatches(entry, [])).toBe(entry);
  });
});
