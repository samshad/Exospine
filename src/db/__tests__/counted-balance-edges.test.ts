/** #702: when the app must not ask, the merge, and the read itself. */
import {
  type CivilDate,
  countedQuestions,
  type Entry,
  type MinorUnits,
  utcMillis,
  watchesAfterCount,
} from '@/domain';
import { describe, expect, it, vi } from 'vitest';

import { accountMergeBatch as mergeAccountStatements } from './account-merge-batch';
import { listCountedNow } from '../repositories/counted-balance-repository';
import { updateEntryEditorFieldsStatement } from '../repositories/entries-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { CHQ, D20, D25, openCounted, SAV, TODAY } from './counted-balance-setup';

const D15 = '2026-12-15' as CivilDate;

/** Both Accounts counted on 25 December with one older Entry each, and the watch started. */
async function watched() {
  const app = await openCounted();
  const a = await app.add(app.make(5000, D20));
  const b = await app.add(app.make(3000, D20, { direction: 'inflow' }));
  const count = await app.count(100000, D25);
  await app.count(10000, D25, app.sav);
  expect(await app.ask()).toEqual([]);
  const sql = (text: string, ...params: (string | number)[]) =>
    app.client.transaction([{ sql: text, params }]);
  const older = async (accountId = CHQ) => app.add(app.make(700, D15, { accountId }));
  return { ...app, a, b, fix: count, sql, older };
}

const asked = async (app: Awaited<ReturnType<typeof watched>>) =>
  (await app.ask()).map((question) => question.accountId);

describe('no question', () => {
  it('two old rows changed so that they cancel out', async () => {
    const app = await watched();
    await app.remove(app.a);
    await app.remove(app.b);
    await app.add(app.make(2000, D20));
    expect(await asked(app)).toEqual([]);
  });

  it.each(['scheduled', 'skipped'] as const)('an older %s Entry', async (status) => {
    const app = await watched();
    await app.add(app.make(700, D15, { status, scheduleKind: 'upcoming', dueOn: D15 }));
    expect(await asked(app)).toEqual([]);
  });

  it('an older note and Category edit', async () => {
    const app = await watched();
    const next: Entry = { ...app.a, note: 'receipt', updatedAt: utcMillis(9000) };
    await app.client.transaction([updateEntryEditorFieldsStatement(next, ['note', 'categoryId'])]);
    expect(await asked(app)).toEqual([]);
  });

  it('a second count on the same day is the latest one', async () => {
    const app = await watched();
    await app.older();
    await app.count(90000, D25);
    expect(await asked(app)).toEqual([]);
    expect((await app.stored()).get(CHQ)?.sumBefore).toBe(-2700);
  });

  it.each([
    ['the count was deleted', 'DELETE FROM entries WHERE id = ?'],
    [
      'the date of the count was edited',
      `UPDATE entries SET occurred_on = '2026-12-24' WHERE id = ?`,
    ],
    [
      'the count is dated in the future',
      `UPDATE entries SET occurred_on = '2027-01-01' WHERE id = ?`,
    ],
  ])('%s', async (_, text) => {
    const app = await watched();
    await app.older();
    await app.sql(text, app.fix.id);
    expect(await asked(app)).toEqual([]);
  });

  it.each(['not json', '[1]', '{"chq":["fix","2026-13-45",1]}', '{"gone":["x","2026-12-25",1]}'])(
    'the stored text %s',
    async (text) => {
      const app = await watched();
      await app.sql(
        'UPDATE device_preferences SET value = ? WHERE key = ?',
        text,
        'countedBalances',
      );
      await app.older();
      expect(await asked(app)).toEqual([]);
      expect([...(await app.stored()).keys()].sort()).toEqual([CHQ, SAV]);
    },
  );

  it('one broken Account does not take the question of the other', async () => {
    const app = await watched();
    const text = JSON.stringify({ chq: 7, sav: [...(await storedSav(app))] });
    await app.sql('UPDATE device_preferences SET value = ? WHERE key = ?', text, 'countedBalances');
    await app.older();
    await app.older(SAV);
    expect(await asked(app)).toEqual([SAV]);
  });

  it('a Closed Account, also after it is opened again', async () => {
    const app = await watched();
    await app.older();
    await app.sql('UPDATE accounts SET is_closed = 1 WHERE id = ?', CHQ);
    expect(await asked(app)).toEqual([]);
    await app.sql('UPDATE accounts SET is_closed = 0 WHERE id = ?', CHQ);
    expect(await asked(app)).toEqual([]);
  });

  it('a deleted Account', async () => {
    const app = await watched();
    await app.sql('DELETE FROM accounts WHERE id = ?', CHQ);
    expect(await asked(app)).toEqual([]);
    expect([...(await app.stored()).keys()]).toEqual([SAV]);
  });

  it('a sum too large to show', async () => {
    const app = await watched();
    const huge = Number.MAX_SAFE_INTEGER as MinorUnits;
    await app.add(app.make(huge, D15));
    await app.add(app.make(huge, D15));
    await app.older(SAV);
    expect(await asked(app)).toEqual([SAV]);
  });

  it('nothing moved: the read writes nothing', async () => {
    const app = await watched();
    const write = vi.spyOn(app.client, 'transaction');
    await app.ask();
    expect(write).not.toHaveBeenCalled();
  });
});

async function storedSav(app: Awaited<ReturnType<typeof watched>>) {
  const watch = (await app.stored()).get(SAV);
  if (watch === undefined) throw new Error('no watch');
  return [watch.id, watch.date, watch.sumBefore];
}

it('a count dated in the future does not hide the one before it', async () => {
  const app = await watched();
  const later = await app.count(5000, TODAY);
  await app.sql("UPDATE entries SET occurred_on = '2027-01-01' WHERE id = ?", later.id);
  await app.older();
  expect(await app.ask()).toMatchObject([{ accountId: CHQ, date: D25, counted: 100000 }]);
});

describe('a count that matches', () => {
  it.each([
    ['on the counted day', D25, []],
    ['on a later day', TODAY, []],
    ['on an earlier day', D20, [CHQ]],
  ])('%s', async (_, day, left) => {
    const app = await watched();
    await app.older();
    const now = (await listCountedNow(app.client, TODAY)).find((row) => row.accountId === CHQ);
    if (now === undefined) throw new Error('not counted');
    await app.remember(watchesAfterCount(await app.stored(), now, day));
    expect(await asked(app)).toEqual(left);
  });
});

describe('after "Keep balance"', () => {
  it('the kept row loses the tie on createdAt and id: the answered watch stays quiet', async () => {
    const app = await watched();
    await app.older();
    const [question] = await app.ask();
    if (question === undefined) throw new Error('no question');
    const row = await app.keep(question);
    await app.sql(`UPDATE entries SET id = 'a', created_at = ? WHERE id = ?`, 0, row.id);
    await app.sql('UPDATE entries SET created_at = 0 WHERE id = ?', app.fix.id);
    const [now] = await listCountedNow(app.client, TODAY);
    expect(now?.id).toBe(app.fix.id);
    expect(countedQuestions(await app.stored(), now ? [now] : []).questions).toHaveLength(1);
    await app.remember(new Map(await app.stored()).set(CHQ, question.next));
    expect(await asked(app)).toEqual([]);
  });
});

describe('Account Merge', () => {
  it('drops the watch of its two Accounts, open question and all; a third keeps its', async () => {
    const app = await watched();
    const cash = testAccount({ id: 'cash' as typeof CHQ, name: 'Cash' });
    await app.client.transaction([accountStatement(cash)]);
    await app.count(2000, D25, cash);
    await app.ask();
    await app.older();
    await app.older(cash.id);
    expect(await asked(app)).toEqual([cash.id, CHQ]);
    const statements = await mergeAccountStatements(app.client, app.sav, app.chq, utcMillis(9000));
    await app.client.transaction(statements);
    expect([...(await app.stored()).keys()]).toEqual([cash.id]);
    expect(await asked(app)).toEqual([cash.id]);
  });

  it('an answer given for a third Account while the merge waits is kept', async () => {
    const app = await watched();
    const cash = testAccount({ id: 'cash' as typeof CHQ, name: 'Cash' });
    await app.client.transaction([accountStatement(cash)]);
    const merge = await mergeAccountStatements(app.client, cash, app.sav, utcMillis(9000));
    await app.older();
    const [question] = await app.ask();
    if (question === undefined) throw new Error('no question');
    await app.remember(new Map(await app.stored()).set(CHQ, question.next));
    await app.client.transaction(merge);
    expect([...(await app.stored()).keys()]).toEqual([CHQ]);
    expect(await asked(app)).toEqual([]);
  });
});

describe('the read', () => {
  it('finds the rows of an Account by its index', async () => {
    const app = await watched();
    const query = vi.spyOn(app.client, 'query');
    await listCountedNow(app.client, TODAY);
    const [sql, params] = query.mock.calls[0] ?? [];
    query.mockRestore();
    const steps = await app.client.query<{ detail: string }>(
      `EXPLAIN QUERY PLAN ${String(sql)}`,
      params,
    );
    expect(steps.map(({ detail }) => detail).join('\n')).toMatch(
      /SEARCH e USING INDEX entries_by_account/,
    );
  });
});
