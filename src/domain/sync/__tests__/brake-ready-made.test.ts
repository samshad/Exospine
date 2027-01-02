// @vitest-environment node
import { describe, expect, it } from 'vitest';

import type { BackupCategoryRow, BackupData } from '../../snapshot/backup-schema';
import { checkBrake } from '../brake';
import { mergeData } from '../merge';
import { namedFile, withData } from './helpers/files';
import { readyMadeRows, starterRows } from './helpers/ready-made-rows';
import { categoryRow, entryRow, markerRow } from './helpers/rows';

type Rows = readonly BackupCategoryRow[];

const entries = (count: number) =>
  Array.from({ length: count }, (_, i) => entryRow({ id: `e-${String(i)}` }));
const gone = (rows: readonly { id: string }[], table = 'categories') =>
  rows.map((row) => markerRow(table, row.id, 200));
const goneFile = (device: string, rows: Rows) =>
  namedFile(device, withData({ delete_markers: gone(rows) }));

function brake(local: Partial<BackupData>, ...others: Partial<BackupData>[]) {
  const here = withData(local);
  const files = others.map((data, i) => namedFile(i === 0 ? 'Phone' : 'Tablet', withData(data)));
  return checkBrake(here, mergeData(here, files, new Set()), files);
}

const ready = readyMadeRows();
const subs = ready.filter((row) => row.parent_id !== null);

describe.each([
  ['the old 12', starterRows()],
  ['the full list of 272', readyMadeRows()],
])('R37, plan §7: the limits beside %s, all unused', (_, beside) => {
  it.each([
    ['20 of 300 Entries deleted: Sync goes on', 300, 20, null],
    ['21 of 300 Entries deleted: Sync stops and says 21', 300, 21, 21],
    ['5 of 50 Entries deleted: Sync goes on', 50, 5, null],
    ['5 of 49 Entries deleted: Sync stops and says 5', 49, 5, 5],
  ])('%s, whether the unused Categories stay or go', (_name, all, removed, count) => {
    const local = { categories: beside, entries: entries(all) };
    const expected = count === null ? null : { count, device: 'Phone' };
    const staying = { delete_markers: gone(entries(removed), 'entries') };
    const going = {
      delete_markers: [...staying.delete_markers, ...gone(beside)],
    };
    expect(brake(local, staying)).toEqual(expected);
    expect(brake(local, going)).toEqual(expected);
  });
});

describe('R37, plan §7: only unused ready-made Categories are deleted', () => {
  const starterIds = new Set(starterRows().map((row) => row.id));

  it.each([
    ['the old 12 in their first form', starterRows(), starterRows()],
    ['the 12 as the full list has them', ready.filter((r) => starterIds.has(r.id)), starterRows()],
    ['30 Subcategories of the full list', ready, subs.slice(0, 30)],
    ['all 272', ready, ready],
  ])('deleting %s does not stop Sync', (_, here, deleted) => {
    expect(brake({ categories: here }, { delete_markers: gone(deleted) })).toBeNull();
  });
});

describe('R37, plan §7: 30 deleted Subcategories, some used by an Entry', () => {
  const thirty = subs.slice(0, 30);
  const using = (count: number) =>
    thirty
      .slice(0, count)
      .map((sub, i) =>
        entryRow({ id: `use-${String(i)}`, category_id: sub.parent_id, subcategory_id: sub.id }),
      );
  const deleted = { delete_markers: gone(thirty) };

  it('one used: Sync goes on', () => {
    expect(brake({ categories: ready, entries: using(1) }, deleted)).toBeNull();
  });

  it('21 used: Sync stops and says 21', () => {
    expect(brake({ categories: ready, entries: using(21) }, deleted)).toEqual({
      count: 21,
      device: 'Phone',
    });
  });

  it('20 used beside 300 more Entries: Sync goes on', () => {
    const local = { categories: ready, entries: [...using(20), ...entries(300)] };
    expect(brake(local, deleted)).toBeNull();
  });
});

describe('R37, plan §7: a changed ready-made Category counts like anything else', () => {
  const parent = ready.find((row) => row.id === subs[0]?.parent_id);
  const five = subs.filter((row) => row.parent_id === parent?.id).slice(0, 5);
  const other = ready.find(
    (row) => row.parent_id === null && row.kind === parent?.kind && row.id !== parent.id,
  );

  const changes: [string, (row: BackupCategoryRow) => Partial<BackupCategoryRow>][] = [
    ['renamed', (row) => ({ name: `${row.name} at home` })],
    ['given another icon', () => ({ icon: 'my-own-icon' })],
    ['given a colour', () => ({ colour: 3 })],
    ['given an emoji', () => ({ emoji: '🍎' })],
    ['archived', () => ({ is_archived: 1 })],
    ['reordered', (row) => ({ sort_order: row.sort_order + 100 })],
    ['moved under another Category', () => ({ parent_id: other?.id ?? '' })],
  ];

  describe.each(changes)('%s', (_, change) => {
    // The stamp stays as made, so that the one changed value alone decides.
    const changed = five.map((row) => ({ ...row, ...change(row) }));
    const here = ready.map((row) => changed.find((c) => c.id === row.id) ?? row);

    it('5 changed on this Device and deleted elsewhere: Sync stops and says 5', () => {
      expect(five).toHaveLength(5);
      expect(brake({ categories: here }, { delete_markers: gone(five) })).toEqual({
        count: 5,
        device: 'Phone',
      });
    });

    it('5 changed only in another file and deleted: Sync stops and says 5', () => {
      const files = [
        goneFile('Phone', five),
        namedFile('Tablet', withData({ categories: changed })),
      ];
      const local = withData({ categories: ready });
      expect(checkBrake(local, mergeData(local, files, new Set()), files)).toEqual({
        count: 5,
        device: 'Phone',
      });
    });
  });
});

describe('R37: one that was changed counts like anything else, also when it was put back', () => {
  const five = subs.slice(0, 5);
  /** Archived and restored: every value is the shipped one again, only the time is later. */
  const here = ready.map((row) =>
    five.some((sub) => sub.id === row.id) ? { ...row, updated_at: 101 } : row,
  );

  it('5 archived and restored, then deleted elsewhere unused: Sync stops and says 5', () => {
    expect(brake({ categories: here }, { delete_markers: gone(five) })).toEqual({
      count: 5,
      device: 'Phone',
    });
  });
});

describe('R37, plan §7: changed Kind, or one of the old 12 renamed', () => {
  it('a Category and its 7 Subcategories switched to the other Kind, then deleted: stops with 8', () => {
    const main = ready.find((row) => row.id === 'cat-groceries');
    const whole = ready.filter((row) => row.id === main?.id || row.parent_id === main?.id);
    const switched = ready.map((row) =>
      whole.includes(row) ? { ...row, kind: 'income' as const } : row,
    );
    expect(main?.kind).toBe('expense');
    expect(brake({ categories: switched }, { delete_markers: gone(whole) })).toEqual({
      count: 8,
      device: 'Phone',
    });
  });

  it('5 of the old 12, in their first form, renamed and then deleted elsewhere: stops with 5', () => {
    const renamed = starterRows().map((row, i) =>
      i < 5 ? { ...row, name: `${row.name} at home` } : row,
    );
    const deleted = { delete_markers: gone(renamed.slice(0, 5)) };
    expect(brake({ categories: renamed }, deleted)).toEqual({ count: 5, device: 'Phone' });
  });
});

describe("R37, plan §7: a person's own Subcategory under a ready-made Category", () => {
  const mains = ready.filter((row) => row.parent_id === null).slice(0, 3);
  const theirs = subs.filter((row) => mains.some((main) => main.id === row.parent_id));
  const own = mains.map((main, i) =>
    categoryRow({
      id: `own-${String(i)}`,
      name: `Mine ${String(i)}`,
      kind: main.kind,
      parent_id: main.id,
      updated_at: 150,
      created_at: 150,
    }),
  );

  it('3 own and their 3 Categories deleted: Sync stops and says 6', () => {
    const deleted = { delete_markers: gone([...mains, ...theirs, ...own]) };
    expect(brake({ categories: [...ready, ...own] }, deleted)).toEqual({
      count: 6,
      device: 'Phone',
    });
  });

  it('3 untouched Categories, one Subcategory of each renamed, all deleted: stops with 6', () => {
    const first = mains.map((main) => theirs.find((sub) => sub.parent_id === main.id));
    const here = ready.map((row) =>
      first.includes(row) ? { ...row, name: `${row.name} at home` } : row,
    );
    const deleted = { delete_markers: gone([...mains, ...theirs]) };
    expect(brake({ categories: here }, deleted)).toEqual({ count: 6, device: 'Phone' });
  });
});
