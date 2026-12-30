// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { utcMillis } from '../../dates/instant';
import { isUntouched, joinData } from '../first-join';
import { STARTER_IDS } from '../starter-categories';
import { namedFile, untouchedData, withData } from './helpers/files';
import { accountRow, bookRow, categoryRow, entryRow, markerRow, settingRow } from './helpers/rows';
import { goalRow, savedTitleRow } from './helpers/rows-plan';

const [FIRST_STARTER = 'cat-food', SECOND_STARTER = 'cat-rent'] = [...STARTER_IDS];
const NOW = utcMillis(10_000);

describe('isUntouched', () => {
  it('returns true for a fresh device with or without mainCurrency', () => {
    expect(isUntouched(untouchedData('CAD'))).toBe(true);
    expect(isUntouched(untouchedData(null))).toBe(true);
  });

  it('returns false when any untouched condition fails', () => {
    const base = untouchedData('CAD');
    expect(isUntouched({ ...base, books: [bookRow({ id: 'home', updated_at: 1 })] })).toBe(false);
    expect(
      isUntouched({
        ...base,
        accounts: [accountRow({ id: 'default', created_at: 100, updated_at: 101 })],
      }),
    ).toBe(false);
    expect(
      isUntouched({
        ...base,
        accounts: [...base.accounts, accountRow({ id: 'acc-2', is_default: 0 })],
      }),
    ).toBe(false);
    expect(
      isUntouched({
        ...base,
        categories: [...base.categories, categoryRow({ id: 'custom-cat' })],
      }),
    ).toBe(false);
    expect(
      isUntouched({
        ...base,
        categories: base.categories.map((c, i) => (i === 0 ? { ...c, updated_at: 101 } : c)),
      }),
    ).toBe(false);
    expect(
      isUntouched({
        ...base,
        synced_settings: [...base.synced_settings, settingRow('cycleStartDay', '15', 100)],
      }),
    ).toBe(false);
    expect(isUntouched({ ...base, entries: [entryRow()] })).toBe(false);
    expect(isUntouched({ ...base, goals: [goalRow()] })).toBe(false);
  });
});

describe('joinData: Drive precedence & refinement #8 (Starter Categories)', () => {
  it('lets Drive win for Main Currency, synced settings, Home, default, and Starter Categories', () => {
    const local = withData({
      books: [bookRow({ id: 'home', name: 'Local Home', updated_at: 900 })],
      accounts: [
        accountRow({ id: 'default', name: 'Local Cash', currency: 'CAD', updated_at: 900 }),
      ],
      categories: [categoryRow({ id: FIRST_STARTER, name: 'Local Starter', updated_at: 900 })],
      synced_settings: [
        settingRow('mainCurrency', 'CAD', 900),
        settingRow('cycleStartDay', '20', 900),
      ],
      delete_markers: [markerRow('categories', SECOND_STARTER, 950, 'm-local-del')],
    });
    const drive = withData({
      books: [bookRow({ id: 'home', name: 'Drive Home', updated_at: 200 })],
      accounts: [
        accountRow({ id: 'default', name: 'Drive Cash', currency: 'CAD', updated_at: 200 }),
      ],
      categories: [
        categoryRow({ id: FIRST_STARTER, name: 'Drive Starter', updated_at: 200 }),
        categoryRow({ id: SECOND_STARTER, name: 'Drive Second', updated_at: 200 }),
      ],
      synced_settings: [
        settingRow('mainCurrency', 'CAD', 200),
        settingRow('cycleStartDay', '1', 200),
      ],
    });

    const res = joinData(local, [namedFile('Phone', drive)], 'Laptop', NOW);
    expect('kind' in res).toBe(false);
    if ('kind' in res) return;

    expect(res.data.books.find((b) => b.id === 'home')?.name).toBe('Drive Home');
    expect(res.data.accounts.find((a) => a.id === 'default')?.name).toBe('Drive Cash');
    expect(res.data.categories.find((c) => c.id === FIRST_STARTER)?.name).toBe('Drive Starter');
    expect(res.data.categories.find((c) => c.id === SECOND_STARTER)?.name).toBe('Drive Second');
    expect(res.data.synced_settings.find((s) => s.key === 'cycleStartDay')?.value).toBe('1');
    // Local marker for Drive-present Starter Category is dropped
    expect(res.data.delete_markers.find((m) => m.id === 'm-local-del')).toBeUndefined();
  });

  it('refinement #8: Starter Category deleted on Drive stays if referenced locally, goes if unused & untouched, else normal merge', () => {
    const [sUsed = 's1', sUnused = 's2', sEditedKeep = 's3', sEditedDrop = 's4'] = [...STARTER_IDS];
    const local = withData({
      books: [bookRow({ id: 'home' })],
      accounts: [accountRow({ id: 'default', currency: 'CAD' })],
      categories: [
        categoryRow({ id: sUsed, name: 'Used Starter', created_at: 100, updated_at: 100 }),
        categoryRow({ id: sUnused, name: 'Unused Untouched', created_at: 100, updated_at: 100 }),
        categoryRow({ id: sEditedKeep, name: 'Edited Newer', created_at: 100, updated_at: 600 }),
        categoryRow({ id: sEditedDrop, name: 'Edited Older', created_at: 100, updated_at: 200 }),
      ],
      saved_titles: [savedTitleRow({ id: 'st-1', category_id: sUsed })],
      synced_settings: [settingRow('mainCurrency', 'CAD', 100)],
    });
    const drive = withData({
      books: [bookRow({ id: 'home' })],
      accounts: [accountRow({ id: 'default', currency: 'CAD' })],
      synced_settings: [settingRow('mainCurrency', 'CAD', 100)],
      delete_markers: [
        markerRow('categories', sUsed, 500, 'm-used'),
        markerRow('categories', sUnused, 50, 'm-unused'),
        markerRow('categories', sEditedKeep, 500, 'm-keep'),
        markerRow('categories', sEditedDrop, 500, 'm-drop'),
      ],
    });

    const res = joinData(local, [namedFile('Phone', drive)], 'Laptop', NOW);
    expect('kind' in res).toBe(false);
    if ('kind' in res) return;

    const usedCat = res.data.categories.find((c) => c.id === sUsed);
    expect(usedCat).toBeDefined();
    expect(usedCat?.updated_at).toBeGreaterThanOrEqual(501);
    expect(res.data.categories.find((c) => c.id === sUnused)).toBeUndefined();
    expect(res.data.categories.find((c) => c.id === sEditedKeep)?.name).toBe('Edited Newer');
    expect(res.data.categories.find((c) => c.id === sEditedDrop)).toBeUndefined();
  });
});
