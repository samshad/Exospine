/** #745: the answers to a question about a moved count, also when a write has to wait. */
import { type CivilDate, type CountedQuestion, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import { updateEntryEditorFieldsStatement } from '../repositories/entries-repository';
import { type Answers, CHQ, D25, openAnswers } from './counted-answer-setup';

const D18 = '2026-12-18' as CivilDate;
const BOTH = ['Keep balance', 'Use new balance'] as const;
type Answer = (typeof BOTH)[number];

/** Chequing, counted as 90.00, its count moved from 25 to 18 December, before 100.00 came in. */
async function asking() {
  const app = await openAnswers();
  const [row] = await app.client.query<{ id: string }>(
    "SELECT id FROM entries WHERE kind = 'balance-correction' AND account_id = 'chq'",
  );
  const moved = { ...app.make(1000, D18), id: row?.id as never, updatedAt: utcMillis(9000) };
  await app.client.transaction([updateEntryEditorFieldsStatement(moved, ['occurredOn'])]);
  const asked = await app.question();
  expect(asked).toMatchObject({ date: D18, counted: 9000, balanceOnDate: -1000 });
  return { app, asked };
}

const press = (app: Answers, answer: Answer, asked: CountedQuestion) =>
  answer === 'Keep balance' ? app.keep(app.keepInput(asked)) : app.accept(app.acceptInput(asked));
const pressKept = (app: Answers, answer: Answer, asked: CountedQuestion) =>
  answer === 'Keep balance'
    ? app.keepKept(app.keepInput(asked))
    : app.acceptKept(app.acceptInput(asked));

const answered = async (app: Answers, answer: Answer) => {
  expect(await app.balance(D18)).toBe(answer === 'Keep balance' ? 9000 : -1000);
  expect(await app.kept()).toBe(answer === 'Keep balance' ? 1 : 0);
  expect((await app.ask()).map(({ accountId }) => accountId)).not.toContain(CHQ);
};

describe.each(BOTH)('%s', (answer) => {
  it('saves the answer', async () => {
    const { app, asked } = await asking();
    expect(await press(app, answer, asked)).toMatchObject({ kind: 'saved' });
    await answered(app, answer);
  });

  it('storage refuses, then recovers: saved once, and told', async () => {
    const { app, asked } = await asking();
    app.refuse();
    await pressKept(app, answer, asked);
    await app.recover();
    expect(app.late.map(({ kind }) => kind)).toEqual(['saved']);
    await answered(app, answer);
  });

  it('an Entry of the old counted day before the press: the new figures are asked', async () => {
    const { app, asked } = await asking();
    await app.add(app.make(100, D25));
    expect(await press(app, answer, asked)).toMatchObject({ kind: 'balance-changed' });
    expect(await app.kept()).toBe(0);
    expect(await app.question()).toMatchObject({ counted: 8900, balanceOnDate: -1000 });
  });

  it('an Entry of the old counted day while the answer waits: nothing is written', async () => {
    const { app, asked } = await asking();
    const before = await app.text();
    app.refuse();
    await pressKept(app, answer, asked);
    await app.elsewhere(() => app.add(app.make(100, D25)));
    await app.recover();
    expect(app.late.map(({ kind }) => kind)).toEqual(['balance-changed']);
    expect(await app.text()).toBe(before);
    expect(await app.kept()).toBe(0);
  });
});
