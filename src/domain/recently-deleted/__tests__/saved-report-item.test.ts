import { describe, expect, it } from 'vitest';

import {
  type AccountId,
  buildDeleteBundle,
  checkRestore,
  planGroupRestore,
  SAVED_REPORTS_MAX,
  utcMillis,
} from '../..';
import { ctx, NOW, savedReport, savedReportItem } from './fixtures';

describe('Saved Report item', () => {
  it('is titled by its name, with no amount, date or id lists, and one saved_reports marker', () => {
    const report = savedReport('r1', 'Q4 Clinic Expenses', 3);
    const bundle = buildDeleteBundle([{ type: 'saved-report', report }], NOW, 'g1');

    expect(bundle.items).toHaveLength(1);
    expect(bundle.items[0]).toMatchObject({
      id: 'g1:r1',
      itemType: 'saved-report',
      itemId: 'r1',
      title: 'Q4 Clinic Expenses',
      amountMinor: null,
      currency: null,
      entryDate: null,
      accountIds: [],
      categoryIds: [],
      bookIds: [],
      payload: { type: 'saved-report', report },
    });
    expect(bundle.markers).toEqual([
      {
        id: 'g1:saved_reports:r1',
        tableName: 'saved_reports',
        rowId: 'r1',
        deletedAt: utcMillis(10_000),
      },
    ]);
  });

  it('never names an Account, Category or Book, even when its filter does (ADR 0042)', () => {
    const report = savedReport('r1', 'Mine');
    const withFilter = {
      ...report,
      state: {
        ...report.state,
        filter: { ...report.state.filter, accountIds: ['a1' as AccountId] },
      },
    };
    const [item] = buildDeleteBundle(
      [{ type: 'saved-report', report: withFilter }],
      NOW,
      'g1',
    ).items;
    expect(item?.accountIds).toEqual([]);
    expect(item?.categoryIds).toEqual([]);
    expect(item?.bookIds).toEqual([]);
  });

  it('restores when no live report has its name, case and spaces ignored otherwise', () => {
    const item = savedReportItem(savedReport('r1', 'Q4 Clinic'));
    expect(checkRestore(item, ctx({ savedReports: [savedReport('r2', 'Other')] }))).toEqual({
      kind: 'ok',
    });
    expect(checkRestore(item, ctx({ savedReports: [savedReport('r2', '  q4 CLINIC ')] }))).toEqual({
      kind: 'name-taken',
      name: 'Q4 Clinic',
    });
  });

  it('a group restore counts the reports it restores against the cap (D31)', () => {
    const live = Array.from({ length: SAVED_REPORTS_MAX - 1 }, (_, i) =>
      savedReport(`live${String(i)}`, `Live ${String(i)}`),
    );
    const first = savedReportItem(savedReport('a', 'A'), 'g1');
    const second = savedReportItem(savedReport('b', 'B'), 'g1');

    const plan = planGroupRestore([first, second], ctx({ savedReports: live }));

    expect(plan.restore).toEqual([first]);
    expect(plan.kept).toEqual([{ item: second, check: { kind: 'saved-reports-full' } }]);
  });
});
