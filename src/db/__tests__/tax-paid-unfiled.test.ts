// @vitest-environment node
import type { Entry, TaxFilingId } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listTaxPaid } from '../repositories/tax-settlement-repository';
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
    expect(all.get(null)).toEqual([{ currency: 'CAD', paid: 3000 }]);
  });

  it('has no null entry when every payment names a filing', async () => {
    client = await openStudio([paid('linked', 'outflow', 12000, { taxFilingId: FILING })]);
    expect((await listTaxPaid(client)).has(null)).toBe(false);
  });
});
