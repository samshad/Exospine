import {
  type AccountId,
  balanceCorrectionEntry,
  type BookId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type Entry,
  entryDefaults,
  type EntryId,
  HOME_BOOK_ID,
  type MinorUnits,
} from '@/domain';

import { ACC, BOOK_STUDIO, CHEQUING, DEMO_ACCOUNTS, DEMO_NOW } from './demo-data';

const CAD = 'CAD' as CurrencyCode;
const EUR = 'EUR' as CurrencyCode;

interface Spec {
  id: string;
  account: AccountId;
  on: string;
  amount: number;
  direction: Entry['direction'];
  title: string;
  category?: string;
  sub?: string;
  book?: BookId;
  note?: string;
}

const standard = (s: Spec): Entry => ({
  ...entryDefaults(DEMO_NOW),
  id: s.id as EntryId,
  accountId: s.account,
  categoryId: (s.category ?? null) as CategoryId | null,
  subcategoryId: (s.sub ?? null) as CategoryId | null,
  kind: 'standard',
  direction: s.direction,
  status: 'posted',
  amount: s.amount as MinorUnits,
  currency: DEMO_ACCOUNTS.find((a) => a.id === s.account)?.currency ?? CAD,
  occurredOn: s.on as CivilDate,
  title: s.title,
  note: s.note ?? '',
  bookId: s.book ?? HOME_BOOK_ID,
});

const out = (s: Omit<Spec, 'direction'>) => standard({ ...s, direction: 'outflow' });
const inn = (s: Omit<Spec, 'direction'>) => standard({ ...s, direction: 'inflow' });

function transfer(group: string, on: string, amount: number): readonly [Entry, Entry] {
  const half = (id: string, accountId: AccountId, direction: Entry['direction']): Entry => ({
    ...entryDefaults(DEMO_NOW),
    id: id as EntryId,
    accountId,
    categoryId: null,
    subcategoryId: null,
    kind: 'transfer',
    direction,
    status: 'posted',
    amount: amount as MinorUnits,
    currency: CAD,
    occurredOn: on as CivilDate,
    title: 'Card payment',
    note: '',
    bookId: HOME_BOOK_ID,
    transferGroup: group,
  });
  return [half(`${group}-out`, ACC.chequing, 'outflow'), half(`${group}-in`, ACC.card, 'inflow')];
}

const correction = (id: string, on: string, amount: number): Entry =>
  balanceCorrectionEntry({
    id: id as EntryId,
    account: CHEQUING,
    direction: 'inflow',
    amount: amount as MinorUnits,
    occurredOn: on as CivilDate,
    title: '',
    now: DEMO_NOW,
  });

const withEquivalent = (entry: Entry): Entry => ({
  ...entry,
  equivalentAmount: 6_200 as MinorUnits,
  equivalentCurrency: EUR,
});

/** Posted Entries over twelve days: a Refund, a Transfer, an Equivalent and a Balance Correction. */
export const DEMO_ENTRIES: readonly Entry[] = [
  correction('demo-e01', '2026-12-01', 250_000),
  inn({
    id: 'demo-e02',
    account: ACC.chequing,
    on: '2026-12-01',
    amount: 320_000,
    title: 'Paycheque',
    category: 'cat-salary',
  }),
  out({
    id: 'demo-e03',
    account: ACC.chequing,
    on: '2026-12-02',
    amount: 145_000,
    title: 'Rent',
    category: 'cat-housing',
  }),
  out({
    id: 'demo-e04',
    account: ACC.card,
    on: '2026-12-03',
    amount: 8_742,
    title: 'Weekly shop',
    category: 'cat-groceries',
  }),
  out({
    id: 'demo-e05',
    account: ACC.card,
    on: '2026-12-04',
    amount: 475,
    title: 'Flat white',
    category: 'cat-dining-out',
    sub: 'demo-sub-coffee',
  }),
  out({
    id: 'demo-e06',
    account: ACC.card,
    on: '2026-12-05',
    amount: 3_850,
    title: 'Pad thai night',
    category: 'cat-dining-out',
    sub: 'demo-sub-takeout',
  }),
  inn({
    id: 'demo-e07',
    account: ACC.card,
    on: '2026-12-06',
    amount: 3_850,
    title: 'Pad thai night, refunded',
    category: 'cat-dining-out',
    sub: 'demo-sub-takeout',
  }),
  out({
    id: 'demo-e08',
    account: ACC.chequing,
    on: '2026-12-06',
    amount: 12_900,
    title: 'Vet check-up',
    category: 'demo-cat-pets',
    sub: 'demo-sub-vet',
  }),
  out({
    id: 'demo-e09',
    account: ACC.chequing,
    on: '2026-12-07',
    amount: 5_499,
    title: 'Dog food',
    category: 'demo-cat-pets',
    sub: 'demo-sub-food',
  }),
  inn({
    id: 'demo-e10',
    account: ACC.chequing,
    on: '2026-12-08',
    amount: 90_000,
    title: 'Logo project',
    category: 'demo-cat-freelance',
    book: BOOK_STUDIO,
  }),
  out({
    id: 'demo-e11',
    account: ACC.chequing,
    on: '2026-12-09',
    amount: 2_300,
    title: 'Studio software',
    category: 'cat-shopping',
    book: BOOK_STUDIO,
    note: 'Annual plan',
  }),
  withEquivalent(
    out({
      id: 'demo-e12',
      account: ACC.chequing,
      on: '2026-12-10',
      amount: 9_100,
      title: 'Berlin train tickets',
      category: 'cat-transport',
    }),
  ),
  ...transfer('demo-xfer', '2026-12-11', 50_000),
  out({
    id: 'demo-e13',
    account: ACC.chequing,
    on: '2026-12-12',
    amount: 6_300,
    title: 'Electric bill',
    category: 'cat-utilities',
  }),
  inn({
    id: 'demo-e14',
    account: ACC.euro,
    on: '2026-12-04',
    amount: 120_000,
    title: 'Savings top-up',
    category: 'cat-other-income',
  }),
  inn({
    id: 'demo-e15',
    account: ACC.old,
    on: '2026-06-15',
    amount: 40_000,
    title: 'Gift from Gran',
    category: 'cat-other-income',
  }),
  out({
    id: 'demo-e16',
    account: ACC.old,
    on: '2026-09-30',
    amount: 15_000,
    title: 'Course fee',
    category: 'cat-other-expense',
  }),
];
