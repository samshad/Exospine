/** #702: an answer whose question went away meanwhile writes nothing and brings nothing back. */
import { type CountedQuestion, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import { accountMergeBatch as mergeAccountStatements } from './account-merge-batch';
import { type Answers, CHQ, D25, openAnswers, SAV, TODAY } from './counted-answer-setup';

const BOTH = ['Keep balance', 'Use new balance'] as const;
type Answer = (typeof BOTH)[number];

const press = (app: Answers, answer: Answer, asked: CountedQuestion) =>
  answer === 'Keep balance' ? app.keep(app.keepInput(asked)) : app.accept(app.acceptInput(asked));
const pressKept = (app: Answers, answer: Answer, asked: CountedQuestion) =>
  answer === 'Keep balance'
    ? app.keepKept(app.keepInput(asked))
    : app.acceptKept(app.acceptInput(asked));

const sql = (app: Answers, statement: string) => app.client.transaction([{ sql: statement }]);

/** What another tab does to the question while it is open. */
const WAYS: [string, (app: Answers) => Promise<unknown>][] = [
  [
    'the Account is closed',
    (app) => sql(app, "UPDATE accounts SET is_closed = 1 WHERE id = 'chq'"),
  ],
  [
    'the Account is deleted',
    async (app) => {
      await sql(app, "DELETE FROM entries WHERE account_id = 'chq'");
      await sql(app, "DELETE FROM accounts WHERE id = 'chq'");
    },
  ],
  [
    'the Account is merged',
    async (app) => {
      const statements = await mergeAccountStatements(
        app.client,
        app.chq,
        app.sav,
        utcMillis(9000),
      );
      await app.client.transaction(statements);
    },
  ],
  [
    'the count itself is deleted',
    (app) => sql(app, "DELETE FROM entries WHERE account_id = 'chq' AND id LIKE 'fix%'"),
  ],
  [
    'a new count on a later day',
    async (app) => {
      await app.count(7000, TODAY);
    },
  ],
  [
    'a new count on the same day',
    async (app) => {
      await app.count(7000, D25);
    },
  ],
];

const asking = async () => {
  const app = await openAnswers();
  await app.older();
  return { app, asked: await app.question() };
};

/** Every row and the watch, to show that an answer changed nothing. */
const stored = async (app: Answers) => ({
  text: await app.text(),
  entries: await app.client.query('SELECT id, account_id, amount FROM entries ORDER BY id'),
  accounts: await app.client.query('SELECT id, is_closed FROM accounts ORDER BY id'),
});

describe.each(BOTH)('%s', (answer) => {
  it.each(WAYS)('%s: the question is gone, nothing is written', async (_, change) => {
    const { app, asked } = await asking();
    await change(app);
    const before = await stored(app);
    expect(await press(app, answer, asked)).toEqual({ kind: 'question-gone' });
    expect(await stored(app)).toEqual(before);
    expect(app.database.tracker.getState().unsavedCount).toBe(0);
  });

  it.each(WAYS)('%s while the write waited: told late', async (_, change) => {
    const { app, asked } = await asking();
    app.refuse();
    await pressKept(app, answer, asked);
    await app.elsewhere(() => change(app));
    const before = await stored(app);
    await app.recover();
    expect(app.late).toEqual([{ kind: 'question-gone' }]);
    expect(await stored(app)).toEqual(before);
  });
});

/** Another tab answers: its watch and, for "Keep balance", its own row. */
const otherTab = async (app: Answers, answer: Answer, asked: CountedQuestion) => {
  if (answer === 'Keep balance') await app.keep(app.keepInput(asked));
  else await app.accept(app.acceptInput(asked));
};

describe.each(BOTH)('another tab answered first with "%s"', (first) => {
  it.each(BOTH)('"%s" then changes nothing', async (answer) => {
    const { app, asked } = await asking();
    await otherTab(app, first, asked);
    const before = await stored(app);
    const result = await press(app, answer, asked);
    // "Use new balance" twice finds its own watch stored: that is what was asked for.
    const same = first === 'Use new balance' && answer === 'Use new balance';
    expect(result.kind).toBe(same ? 'saved' : 'question-gone');
    expect(await stored(app)).toEqual(before);
  });

  it('after one more older Entry: the old question is gone', async () => {
    const { app, asked } = await asking();
    await otherTab(app, first, asked);
    await app.ask();
    await app.older(CHQ, 200);
    const before = await stored(app);
    expect(await press(app, 'Keep balance', asked)).toEqual({ kind: 'question-gone' });
    expect(await stored(app)).toEqual(before);
  });
});

it('a correction id that landed stays saved, also after the person deleted it', async () => {
  const { app, asked } = await asking();
  const input = app.keepInput(asked);
  await app.keep(input);
  await sql(app, `DELETE FROM entries WHERE id = 'keep1'`);
  await app.client.transaction([
    {
      sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
        VALUES ('m', 'entries', ?, 2, 2, 2)`,
      params: ['keep1'],
    },
  ]);
  expect(await app.keep(input)).toMatchObject({ kind: 'saved' });
  expect(await app.kept()).toBe(0);
});

it('a merge drops only its own watches: the question of a third Account stays', async () => {
  const app = await openAnswers();
  await app.older(SAV);
  const asked = await app.question(SAV);
  await app.client.transaction([
    {
      sql: `UPDATE device_preferences SET value = json_remove(value, '$.chq')
        WHERE key = 'countedBalances'`,
    },
  ]);
  expect(await app.accept(app.acceptInput(asked))).toEqual({ kind: 'saved' });
});
