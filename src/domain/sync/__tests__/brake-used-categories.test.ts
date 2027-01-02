// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { EMPTY_REPORT_FILTER } from '../../reports/report-filter';
import { CUSTOM_REPORT_STATE_VERSION, DEFAULT_VIEW_SETTINGS } from '../../reports/report-state';
import type { BackupCategoryRow, BackupData } from '../../snapshot/backup-schema';
import { checkBrake } from '../brake';
import { mergeData } from '../merge';
import { namedFile, withData } from './helpers/files';
import { readyMadeRows } from './helpers/ready-made-rows';
import { entryRow, markerRow, recentlyDeletedRow } from './helpers/rows';
import {
  budgetLimitRow,
  budgetRow,
  loanRow,
  savedReportRow,
  savedTitleRow,
} from './helpers/rows-plan';

const ready = readyMadeRows();
const five = ready.filter((row) => row.parent_id === null).slice(0, 5);
const ids = five.map((row) => row.id);
const theirSubs = ready.filter((row) => row.parent_id !== null && ids.includes(row.parent_id));
const deleted = [...five, ...theirSubs].map((row) => markerRow('categories', row.id, 200));

const each = (id: string, i: number) => ({ id: `${id}-${String(i)}` });

/** What the person did with the 5 Categories; each kind on its own. */
const uses: [string, Partial<BackupData>, number][] = [
  ['an Entry', { entries: ids.map((id, i) => entryRow({ ...each('e', i), category_id: id })) }, 5],
  [
    'a scheduled Entry',
    {
      entries: ids.map((id, i) =>
        entryRow({
          ...each('s', i),
          category_id: id,
          status: 'scheduled',
          occurred_on: '2027-03-01',
          due_on: '2027-03-01',
          schedule_kind: 'upcoming',
        }),
      ),
    },
    5,
  ],
  ['a Budget', { budgets: [budgetRow({ included_category_ids: JSON.stringify(ids) })] }, 5],
  [
    'a Budget that leaves them out',
    { budgets: [budgetRow({ excluded_category_ids: JSON.stringify(ids) })] },
    5,
  ],
  [
    // The Budget names nothing itself; only its 5 Limits do.
    'a Category Limit',
    {
      budgets: [budgetRow()],
      budget_category_limits: ids.map((id) => budgetLimitRow({ category_id: id })),
    },
    5,
  ],
  [
    'a Loan',
    { loans: ids.map((id, i) => loanRow({ ...each('l', i), counted_category_id: id })) },
    5,
  ],
  [
    "a Loan's interest",
    { loans: ids.map((id, i) => loanRow({ ...each('li', i), interest_category_id: id })) },
    5,
  ],
  [
    'a Saved Title',
    {
      saved_titles: ids.map((id, i) =>
        savedTitleRow({ ...each('t', i), pattern: `shop ${String(i)}`, category_id: id }),
      ),
    },
    5,
  ],
  [
    'a Saved Report filter',
    {
      saved_reports: [
        savedReportRow({
          filter: JSON.stringify({
            version: CUSTOM_REPORT_STATE_VERSION,
            filter: { ...EMPTY_REPORT_FILTER, categoryIds: ids },
            view: DEFAULT_VIEW_SETTINGS,
          }),
        }),
      ],
    },
    5,
  ],
  [
    'an Entry in Recently Deleted',
    {
      recently_deleted: ids.map((id, i) =>
        recentlyDeletedRow({
          ...each('rd', i),
          group_id: `g-${String(i)}`,
          item_id: `old-${String(i)}`,
          category_ids: JSON.stringify([id]),
          rows_json: JSON.stringify({
            type: 'entry',
            rows: [entryRow({ id: `old-${String(i)}`, category_id: id })],
          }),
        }),
      ),
    },
    5,
  ],
];

function brake(local: Partial<BackupData>, others: Partial<BackupData>[]) {
  const here = withData(local);
  const files = others.map((data, i) => namedFile(i === 0 ? 'Phone' : 'Tablet', withData(data)));
  return checkBrake(here, mergeData(here, files, new Set()), files);
}

describe('R37, plan §7: what counts as use of a ready-made Category', () => {
  const phone = { delete_markers: deleted };

  it('5 Categories named only by their own Subcategories, which go too: Sync goes on', () => {
    expect(theirSubs.length).toBeGreaterThan(0);
    expect(brake({ categories: ready }, [phone])).toBeNull();
  });

  describe.each(uses)('%s', (_, use, count) => {
    const expected = { count, device: 'Phone' };

    it('on this Device: Sync stops and says how many go', () => {
      expect(brake({ categories: ready, ...use }, [phone])).toEqual(expected);
    });

    it('only in another file: Sync stops and says how many go', () => {
      expect(brake({ categories: ready }, [phone, use])).toEqual(expected);
    });
  });
});

/** A Category as the app writes it into a Recently Deleted copy. */
const appForm = (row: BackupCategoryRow) => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  parentId: row.parent_id,
  colour: row.colour,
  icon: row.icon,
  emoji: row.emoji,
  sortOrder: row.sort_order,
  isArchived: row.is_archived === 1,
});

describe('R37, plan §7: what is no use', () => {
  /** The copy that the deleting Device keeps of each Category and its Subcategories. */
  const copies = five.map((main, i) => {
    const rows = [main, ...theirSubs.filter((sub) => sub.parent_id === main.id)];
    return recentlyDeletedRow({
      ...each('rd', i),
      group_id: `g-${String(i)}`,
      item_type: 'category',
      item_id: main.id,
      title: main.name,
      amount_minor: null,
      currency: null,
      entry_date: null,
      account_ids: '[]',
      book_ids: '[]',
      category_ids: JSON.stringify(rows.map((row) => row.id)),
      rows_json: JSON.stringify({
        type: 'category',
        category: appForm(main),
        subcategories: rows.slice(1).map(appForm),
        savedTitles: [],
        limits: [],
      }),
    });
  });

  it('the deleted copy in Recently Deleted from the other Device: Sync goes on', () => {
    const phone = { delete_markers: deleted, recently_deleted: copies };
    expect(brake({ categories: ready }, [phone])).toBeNull();
  });

  it('the deleted copy already in Recently Deleted on this Device: Sync goes on', () => {
    const local = { categories: ready, recently_deleted: copies };
    expect(brake(local, [{ delete_markers: deleted }])).toBeNull();
  });
});
