// @vitest-environment node
import type { Entry } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listWaitingEntries, type WaitingQuery } from '../repositories/schedule-queries';
import { upcoming } from './schedule-fixtures';
import { openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const ANY: WaitingQuery = { scope: { kind: 'all' }, dueBy: null, kinds: null, accountId: null };
const ids = (rows: Entry[]) => rows.map((r) => r.id).sort();
const installment = (id: string, kind: Entry['kind'] = 'loan-payment') =>
  upcoming(id, '2026-12-10', { kind, loanId: 'l1', categoryId: null });

describe('listWaitingEntries and loan rows', () => {
  it('lists Installments with the other waiting rows (story 113)', async () => {
    client = await openLedger([installment('inst'), upcoming('bill', '2026-12-10')]);
    expect(ids(await listWaitingEntries(client, ANY))).toEqual(['bill', 'inst']);
  });

  it('lists every waiting loan kind, since nothing hides them any more', async () => {
    client = await openLedger([
      installment('inst'),
      installment('forgive', 'loan-forgiveness'),
      installment('principal', 'loan-principal'),
      upcoming('bill', '2026-12-10'),
    ]);
    expect(ids(await listWaitingEntries(client, ANY))).toEqual([
      'bill',
      'forgive',
      'inst',
      'principal',
    ]);
  });

  it('keeps the Due date narrowing for Installments', async () => {
    client = await openLedger([
      installment('inst'),
      upcoming('early', '2026-12-01'),
      upcoming('late', '2026-12-20'),
    ]);
    const rows = await listWaitingEntries(client, {
      ...ANY,
      dueBy: '2026-12-10' as WaitingQuery['dueBy'],
    });
    expect(ids(rows)).toEqual(['early', 'inst']);
  });
});
