// @vitest-environment node
import { describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import {
  eid,
  entry,
  expectOtherUntouched,
  held,
  lateLinkStatements,
  openWith,
  saved,
  transfer,
} from './attachments-repository-setup';
import { testAttachment } from './helpers/attachments';

const receipt = (entryId: string) => testAttachment({ id: 'new', entryId: eid(entryId) });

const lateLink = (client: DbClient, entryId: string, now: number) =>
  client.transaction(lateLinkStatements(receipt(entryId), now));

type Rows = Awaited<ReturnType<typeof saved>>['entries'];

/** The named Entries got a newer stamp than 2000 and nothing else changed, in them or elsewhere. */
function expectStamped(before: Rows, after: Rows, stamped: readonly string[]) {
  expect(after).toHaveLength(before.length);
  for (const [i, row] of after.entries()) {
    if (!stamped.includes(String(row.id))) {
      expect(row).toEqual(before[i]);
      continue;
    }
    expect(Number(row.updated_at)).toBeGreaterThan(2000);
    expect({ ...row, updated_at: 2000 }).toEqual(before[i]);
  }
}

describe('a receipt that arrives after its Entry was saved', () => {
  it.each([
    { name: 'a later time', now: 9000 },
    { name: 'the time of the old stamp', now: 2000 },
    { name: 'an earlier time', now: 500 },
  ])('gives the Entry a newer stamp, with $name', async ({ now }) => {
    const client = await openWith(entry('e1'), entry('e2'));
    const before = await saved(client);
    await lateLink(client, 'e1', now);
    const after = await saved(client);
    expect(after.attachments.map((row) => row.id)).toEqual(['at-other', 'new']);
    expectStamped(before.entries, after.entries, ['e1']);
    await expectOtherUntouched(client);
  });

  it.each(['t-out', 't-in'])('stamps both halves of a Transfer, added on %s', async (id) => {
    const client = await openWith(...transfer('cash', false), entry('e2'));
    const before = await saved(client);
    await lateLink(client, id, 500);
    expectStamped(before.entries, (await saved(client)).entries, ['t-out', 't-in']);
    await expectOtherUntouched(client);
  });

  it.each<{ name: string; seeds: Statement[]; on: string }>([
    { name: 'the Entry holds 50 already', seeds: [entry('e1'), ...held('e1', 50)], on: 'e1' },
    { name: 'the other Account is closed', seeds: transfer('cash', true), on: 't-out' },
  ])('changes no stamp when $name', async ({ seeds, on }) => {
    const client = await openWith(...seeds);
    const before = await saved(client);
    await lateLink(client, on, 9000);
    expect(await saved(client)).toEqual(before);
    await expectOtherUntouched(client);
  });

  it('changes no stamp when sent a second time', async () => {
    const client = await openWith(entry('e1'));
    await lateLink(client, 'e1', 5000);
    const first = await saved(client);
    expect(Number(first.entries.find((row) => row.id === 'e1')?.updated_at)).toBeGreaterThan(2000);
    await lateLink(client, 'e1', 9000);
    expect(await saved(client)).toEqual(first);
    await expectOtherUntouched(client);
  });

  it('stamps once when both sends are in one save', async () => {
    const client = await openWith(entry('e1'));
    const before = await saved(client);
    await client.transaction([
      ...lateLinkStatements(receipt('e1'), 5000),
      ...lateLinkStatements(receipt('e1'), 9000),
    ]);
    const after = await saved(client);
    expectStamped(before.entries, after.entries, ['e1']);
    const row = after.entries.find((r) => r.id === 'e1');
    expect(Number(row?.updated_at)).toBeGreaterThan(2000);
    expect(Number(row?.updated_at)).toBeLessThan(9000);
    await expectOtherUntouched(client);
  });
});
