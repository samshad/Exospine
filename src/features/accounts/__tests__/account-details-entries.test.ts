import {
  type AccountId,
  type Category,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type Entry,
  type EntryId,
  type MinorUnits,
} from '@/domain';
import { testEntry } from '@/db/testing';
import { describe, expect, it } from 'vitest';

import { buildAccountDayGroups, entryRowPresentation } from '../model/account-details-entries';

const TODAY = '2026-12-12' as CivilDate;
const YESTERDAY = '2026-12-11' as CivilDate;
const DEC_9 = '2026-12-09' as CivilDate;
const CAD = 'CAD' as CurrencyCode;
const CHQ = 'chq' as AccountId;

function entry(id: string, overrides: Omit<Partial<Entry>, 'id'> = {}): Entry {
  return testEntry({
    accountId: CHQ,
    occurredOn: TODAY,
    direction: 'outflow',
    amount: 1000 as MinorUnits,
    currency: CAD,
    ...overrides,
    id: id as EntryId,
  });
}

describe('buildAccountDayGroups', () => {
  it('groups entries by day with Today/Yesterday/date labels and Net including Transfers and Balance Corrections', () => {
    const entries: Entry[] = [
      entry('e1', { occurredOn: TODAY, direction: 'inflow', amount: 5000 as MinorUnits }),
      entry('e2', {
        occurredOn: TODAY,
        kind: 'transfer',
        direction: 'outflow',
        amount: 2000 as MinorUnits,
        transferGroup: 'tg-1',
        categoryId: null,
      }),
      entry('e3', {
        occurredOn: YESTERDAY,
        kind: 'balance-correction',
        direction: 'inflow',
        amount: 750 as MinorUnits,
        categoryId: null,
      }),
      entry('e4', {
        occurredOn: DEC_9,
        direction: 'outflow',
        amount: 1200 as MinorUnits,
      }),
    ];

    const groups = buildAccountDayGroups(entries, TODAY, CAD, false);
    expect(
      groups.map((g) => ({ label: g.label, net: g.net, ids: g.entries.map((e) => e.id) })),
    ).toEqual([
      { label: 'Today · Dec 12', net: 3000, ids: ['e1', 'e2'] },
      { label: 'Yesterday · Dec 11', net: 750, ids: ['e3'] },
      { label: 'Dec 9, 2026', net: -1200, ids: ['e4'] },
    ]);
  });

  it('omits net on the last day when more pages remain', () => {
    const entries: Entry[] = [
      entry('e1', { occurredOn: TODAY, direction: 'inflow', amount: 5000 as MinorUnits }),
      entry('e2', { occurredOn: YESTERDAY, direction: 'outflow', amount: 1500 as MinorUnits }),
    ];

    const groups = buildAccountDayGroups(entries, TODAY, CAD, true);
    expect(groups.map((g) => ({ label: g.label, net: g.net }))).toEqual([
      { label: 'Today · Dec 12', net: 5000 },
      { label: 'Yesterday · Dec 11', net: null },
    ]);
  });

  it('shows no Net on a day holding only Transfers, as the Entries list does (B4)', () => {
    const t1 = entry('t1', {
      kind: 'transfer',
      transferGroup: 'tg-9',
      categoryId: null,
      amount: 2000 as MinorUnits,
    });
    expect(buildAccountDayGroups([t1], TODAY, CAD, false)[0]?.net).toBeNull();
  });
});

describe('entryRowPresentation', () => {
  const categories: Category[] = [
    {
      id: 'cat-food' as CategoryId,
      name: 'Food',
      kind: 'expense',
      parentId: null,
      emoji: null,
      icon: null,
      colour: null,
      sortOrder: 0,
      isArchived: false,
    },
    {
      id: 'cat-coffee' as CategoryId,
      name: 'Coffee',
      kind: 'expense',
      parentId: 'cat-food' as CategoryId,
      emoji: null,
      icon: null,
      colour: null,
      sortOrder: 1,
      isArchived: false,
    },
  ];

  it('returns category path and no tag for standard entries', () => {
    const e = entry('e1', {
      kind: 'standard',
      categoryId: 'cat-food' as CategoryId,
      subcategoryId: 'cat-coffee' as CategoryId,
    });
    expect(entryRowPresentation(e, categories, new Map())).toEqual({
      categoryName: 'Food › Coffee',
    });
  });

  it('returns the partner account name for transfers', () => {
    const e = entry('e2', {
      kind: 'transfer',
      transferGroup: 'tg-1',
      categoryId: null,
    });
    const partners = new Map([['tg-1', 'Travel Card']]);
    expect(entryRowPresentation(e, categories, partners)).toEqual({
      categoryName: 'Travel Card',
    });
  });

  it('returns no category for balance corrections', () => {
    const e = entry('e3', {
      kind: 'balance-correction',
      categoryId: null,
    });
    expect(entryRowPresentation(e, categories, new Map())).toEqual({
      categoryName: null,
    });
  });
});
