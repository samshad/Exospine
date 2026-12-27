import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import {
  type AccountId,
  type CivilDate,
  type EntryId,
  type MinorUnits,
  type CurrencyCode,
} from '@/domain';

import { ONBOARDED } from './render-app';

export const OLD_CARD = 'acc-old' as AccountId;

const row = (id: string, date: string, over = {}) =>
  testEntry({ id: id as EntryId, title: id, occurredOn: date as CivilDate, ...over });

/** Cash: +1,000.00 in February, -300.00 in March, -200.00 in November, +50.00 in December (2026). */
export const YEAR_ENTRIES = [
  row('Bonus', '2026-02-10', { direction: 'inflow', amount: 100000 as MinorUnits }),
  row('Rent', '2026-03-05', { amount: 30000 as MinorUnits }),
  row('Tyres', '2026-11-20', { amount: 20000 as MinorUnits }),
  row('Gift', '2026-12-03', { direction: 'inflow', amount: 5000 as MinorUnits }),
];

/** A closed Account with one Entry in a past year. */
export const OLD_CARD_SEED = [
  accountStatement(
    testAccount({
      id: OLD_CARD,
      name: 'Old Card',
      isClosed: true,
      currency: 'CAD' as CurrencyCode,
    }),
  ),
  ...entrySeed([row('Refund', '2025-06-10', { accountId: OLD_CARD, amount: 4000 as MinorUnits })]),
];

export const YEAR_SEED = [...ONBOARDED, ...OLD_CARD_SEED, ...entrySeed(YEAR_ENTRIES)];
