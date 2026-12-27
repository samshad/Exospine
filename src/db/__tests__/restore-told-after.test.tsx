// A Restore that landed stays told as restored, whatever happens before its check (#738).
import { expect, it } from 'vitest';

import {
  buildDeleteBundle,
  type Account,
  type AccountId,
  type Category,
  DEFAULT_ACCOUNT_ID,
  type DeleteTarget,
  utcMillis,
} from '@/domain';

import { accountMergeBatch as mergeAccountStatements } from './account-merge-batch';
import { listAccounts } from '../repositories/accounts-repository';
import { mergeCategoryStatements } from '../repositories/category-merge-statements';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { testAccount, accountStatement } from '../testing/account-fixture';
import { binEntry, writeBin } from '../testing/bin-fixture';
import { categorySeed } from '../testing/catalog-fixtures';
import { failReads } from '../testing/fail-reads';
import { meanwhileTools } from './restore-told-setup';
import { main, waitingDatabase } from './restore-waiting-setup';

const env = waitingDatabase();
const tools = meanwhileTools(env);

const spare = testAccount({ id: 'a1' as AccountId, name: 'Spare' });
const old: Category = main('old');

const cash = async (): Promise<Account> => {
  const found = (await listAccounts(env.database.client)).find((a) => a.id === DEFAULT_ACCOUNT_ID);
  if (found === undefined) throw new Error('no account');
  return found;
};

interface Case {
  readonly name: string;
  readonly target: DeleteTarget;
  readonly seed: () => Promise<unknown>;
  readonly edit: string;
  readonly merge: () => Promise<Parameters<typeof env.storage.transaction>[0]>;
}

const cases: Case[] = [
  {
    name: 'an Entry',
    target: { type: 'entry', entry: binEntry('e1', { accountId: spare.id }), categoryName: null },
    seed: () => writeBin(env.database, [accountStatement(spare)]),
    edit: "UPDATE entries SET updated_at = updated_at + 1 WHERE id = 'e1'",
    merge: async () =>
      mergeAccountStatements(env.database.client, spare, await cash(), utcMillis(Date.now())),
  },
  {
    name: 'a Category',
    target: { type: 'category', category: old, subcategories: [], savedTitles: [], limits: [] },
    seed: () => writeBin(env.database, categorySeed([main('keep')])),
    edit: "UPDATE categories SET name = 'New' WHERE id = 'old'",
    merge: async () => {
      const merged = await mergeCategoryStatements(
        env.database.client,
        old,
        main('keep'),
        utcMillis(Date.now()),
      );
      if (!merged.ok) throw new Error(merged.error);
      return merged.value;
    },
  },
  {
    name: 'an Account',
    target: { type: 'account', account: spare },
    seed: () => Promise.resolve(),
    edit: "UPDATE accounts SET name = 'New' WHERE id = 'a1'",
    merge: async () =>
      mergeAccountStatements(env.database.client, spare, await cash(), utcMillis(Date.now())),
  },
];

const again = (target: DeleteTarget) =>
  deleteBundleStatements(buildDeleteBundle([target], utcMillis(Date.now()), 'g2'));

type Change = (one: Case, works: typeof env.storage.transaction) => Promise<void>;

const changes: [string, Change][] = [
  ['edited', (one, works) => works([{ sql: one.edit, params: [] }])],
  ['merged away', async (one, works) => works(await one.merge())],
  ['deleted again', (one, works) => works(again(one.target))],
  [
    'deleted again for good',
    async (one, works) => {
      await works(again(one.target));
      await tools.forGood(works);
    },
  ],
];

it.each(cases.flatMap((one) => changes.map(([how, change]) => ({ ...one, how, change }))))(
  'the Restore of $name, $how before the check, is told as restored',
  async (one) => {
    await one.seed();
    const item = await env.bin(one.target);
    tools.onceOut(item, (works) => one.change(one, works));
    expect(await env.restore(item)).toEqual({ kind: 'restored' });
  },
);

it('a check that keeps failing says it could not check', async () => {
  const item = await env.bin({ type: 'account', account: spare });
  failReads(env.database.client, "'recently_deleted:' ||", 3);
  await expect(env.restore(item)).rejects.toThrow('the check after it failed');
}, 15000);
