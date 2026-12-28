// @vitest-environment node
import type { AccountId, Entry, TaxFilingId } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listTaxPaid } from '../repositories/tax-settlement-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openStudio, taxOffice } from './tax-gap-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const FILING = 'filing-q1' as TaxFilingId;
const paid = (
  id: string,
  direction: 'inflow' | 'outflow',
  amount: number,
  over: Partial<Entry> = {},
): Entry => ({ ...taxOffice('2026-04-15', direction, amount), id: id as Entry['id'], ...over });

/** The sums in any order: the plan promises none. */
const expectSums = (
  found: readonly unknown[] | undefined,
  sums: readonly { currency: string; paid: number }[],
) => {
  expect(found).toHaveLength(sums.length);
  expect(found).toEqual(expect.arrayContaining([...sums]));
};

describe('"Paid" of the payments that name no filing (#706)', () => {
  it('lists them under null, and leaves every filing as it was', async () => {
    client = await openStudio([
      paid('linked', 'outflow', 12000, { taxFilingId: FILING }),
      paid('csv', 'outflow', 5000),
      paid('csv-back', 'inflow', 2000),
      paid('later', 'outflow', 900),
    ]);
    // The app never writes one, so the row is changed after its save.
    await client.transaction([
      { sql: "UPDATE entries SET status = 'scheduled' WHERE id = 'later'", params: [] },
    ]);
    const all = await listTaxPaid(client);
    expect([...all.keys()].sort()).toEqual([FILING, null].sort());
    expect(all.get(FILING)).toEqual([{ currency: 'CAD', paid: 12000 }]);
    expectSums(all.get(null), [
      { currency: 'CAD', paid: 5000 },
      { currency: 'CAD', paid: -2000 },
    ]);
  });

  it('keeps a larger refund apart from the payment it would hide (#700)', async () => {
    client = await openStudio([paid('csv', 'outflow', 12000), paid('csv-back', 'inflow', 20000)]);
    expectSums((await listTaxPaid(client)).get(null), [
      { currency: 'CAD', paid: 12000 },
      { currency: 'CAD', paid: -20000 },
    ]);
  });

  it('keeps the currencies apart where no filing is named (#700)', async () => {
    const usd = 'USD' as Entry['currency'];
    const account = testAccount({ id: 'usd' as AccountId, name: 'Dollars', currency: usd });
    client = await openStudio(
      [
        paid('csv', 'outflow', 12000),
        paid('usd-back', 'inflow', 20000, { currency: usd, accountId: account.id }),
      ],
      [accountStatement(account)],
    );
    expectSums((await listTaxPaid(client)).get(null), [
      { currency: 'CAD', paid: 12000 },
      { currency: 'USD', paid: -20000 },
    ]);
  });

  it('still gives one sum for a filing with a payment and a refund (#700)', async () => {
    client = await openStudio([
      paid('linked', 'outflow', 12000, { taxFilingId: FILING }),
      paid('linked-back', 'inflow', 2000, { taxFilingId: FILING }),
    ]);
    expect((await listTaxPaid(client)).get(FILING)).toEqual([{ currency: 'CAD', paid: 10000 }]);
  });

  it('has no null entry when every payment names a filing', async () => {
    client = await openStudio([paid('linked', 'outflow', 12000, { taxFilingId: FILING })]);
    expect((await listTaxPaid(client)).has(null)).toBe(false);
  });
});
