import {
  type AccountId,
  DEFAULT_ACCOUNT_ID,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type Entry,
  entryDefaults,
  type EntryId,
  HOME_BOOK_ID,
  type MinorUnits,
  utcMillis,
} from '@/domain';

/** A valid posted Standard expense in the "Cash" Account; override any field. */
export function testEntry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: 'entry-1' as EntryId,
    accountId: DEFAULT_ACCOUNT_ID,
    categoryId: 'cat-groceries' as CategoryId,
    subcategoryId: null,
    kind: 'standard',
    direction: 'outflow',
    status: 'posted',
    amount: 1200 as MinorUnits,
    currency: 'CAD' as CurrencyCode,
    occurredOn: '2026-12-12' as CivilDate,
    title: '',
    note: '',
    bookId: HOME_BOOK_ID,
    ...entryDefaults(utcMillis(1000)),
    ...overrides,
  };
}

/** One half of a posted Transfer: no Category, group `tg`, an outflow from "Cash" unless overridden. Pair an outflow and an inflow that share `transferGroup`. */
export function testTransferHalf(overrides: Partial<Entry> = {}): Entry {
  return testEntry({
    kind: 'transfer',
    direction: 'outflow',
    categoryId: null,
    transferGroup: 'tg',
    ...overrides,
  });
}

/** Both halves of one posted Transfer in group `group`: `<group>-out` leaves `from`, `<group>-in` reaches `to`; `shared` sets the other fields on both. */
export function testTransfer(
  group: string,
  from: AccountId,
  to: AccountId,
  shared: Partial<Entry> = {},
): [Entry, Entry] {
  const half = (suffix: string, accountId: AccountId, direction: Entry['direction']) =>
    testTransferHalf({
      ...shared,
      id: `${group}-${suffix}` as EntryId,
      accountId,
      direction,
      transferGroup: group,
    });
  return [half('out', from, 'outflow'), half('in', to, 'inflow')];
}
