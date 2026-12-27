import {
  type AccountId,
  type CivilDate,
  type Entry,
  type MinorUnits,
  type TaxFilingId,
} from '@/domain';

import type { DbClient } from '../client/db-client';
import { getEntry } from '../repositories/entries-repository';
import { listTaxPaid, planSaveTaxSettlement } from '../repositories/tax-settlement-repository';
import { listTaxFilings } from '../repositories/tax-filings-repository';
import { saveKeys } from '../save/save-keys';
import type { Database } from '../startup/start-database';
import type { TabOwnership } from '../tabs/tab-ownership';
import { accountStatement } from '../testing/account-fixture';
import { binAccount, openBinDatabase, writeBin } from '../testing/bin-fixture';
import { bookSeed, testBook } from '../testing/catalog-fixtures';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';
import { STUDIO, taxOffice } from './tax-gap-setup';

export const BANK = 'bank' as AccountId;
export const SPARE = 'spare' as AccountId;
export const FILING = 'filing-q1' as TaxFilingId;

export const filing = testTaxFiling(FILING, {
  periodStart: '2026-01-01' as CivilDate,
  periodEnd: '2026-03-31' as CivilDate,
  filedOn: '2026-04-10' as CivilDate,
});

/** A payment for the filing with every field it may carry, so that a lost one shows. */
export const payment = (over: Partial<Entry> = {}): Entry => ({
  ...taxOffice('2026-04-15', 'outflow', 12000),
  accountId: BANK,
  taxFilingId: FILING,
  timeOfDay: 600,
  title: 'Q1 tax',
  note: 'Sent online',
  equivalentAmount: 9000 as MinorUnits,
  equivalentCurrency: 'USD' as Entry['currency'],
  ...over,
});

/**
 * A started database with the Studio Book, two CAD Accounts beside Cash and the filed Q1. Its
 * storage can refuse saves or lose an answer, and `counts` holds what a next start would tell.
 */
export async function openTax(ownership: TabOwnership = fixedOwnership()) {
  const held: DbClient = await createMemoryClient();
  // A handover closes the storage; the test still reads it, as the next tab would.
  held.close = () => Promise.resolve();
  const counts = createMemoryStorage();
  const database = await openBinDatabase(() => Promise.resolve(held), ownership, counts);
  const works = held.transaction.bind(held);
  await writeBin(database, [
    accountStatement(binAccount(BANK)),
    accountStatement(binAccount(SPARE)),
    ...bookSeed([testBook({ id: STUDIO, name: 'Studio' })]),
    taxFilingStatement(filing),
  ]);
  return {
    database,
    counts,
    /** Refuses every save until `recover`. */
    refuse: () => {
      held.transaction = () => Promise.reject(new Error('disk full'));
    },
    recover: () => {
      held.transaction = works;
    },
    /** The next save lands, but its answer does not come back. */
    loseAnswer: () => {
      held.transaction = async (...sent) => {
        held.transaction = works;
        await works(...sent);
        throw new Error('answer lost');
      };
    },
  };
}

export async function pay(database: Database, entry: Entry = payment()): Promise<Entry> {
  await database.tracker.write(saveKeys.entry(entry.id), [
    await planSaveTaxSettlement(database.client, entry, true),
  ]);
  return entry;
}

export const stored = ({ client }: Database, entry: Entry = payment()) =>
  getEntry(client, entry.id);

/** The row as stored, every column, but for the stamp a write gives it. */
export async function columns({ client }: Database, id: string = payment().id) {
  const [row] = await client.query(`SELECT * FROM entries WHERE id = ?`, [id]);
  if (row === undefined) return null;
  return Object.fromEntries(Object.entries(row).filter(([name]) => name !== 'updated_at'));
}

export const paid = async ({ client }: Database) => (await listTaxPaid(client)).get(FILING) ?? [];
export const filingsOf = async ({ client }: Database) =>
  (await listTaxFilings(client)).map(({ id }) => id);
