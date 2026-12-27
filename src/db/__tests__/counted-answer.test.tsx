/** #702: "Keep balance" and "Use new balance" as writes, when nothing else happens in between. */
import type { CivilDate, CountedQuestion, EntryId } from '@/domain';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { failReads } from '../testing/fail-reads';
import { type Answers, CHQ, D25, openAnswers, SAV, TODAY } from './counted-answer-setup';

const BOTH = ['Keep balance', 'Use new balance'] as const;
type Answer = (typeof BOTH)[number];

const press = (app: Answers, answer: Answer, asked: CountedQuestion) =>
  answer === 'Keep balance' ? app.keep(app.keepInput(asked)) : app.accept(app.acceptInput(asked));
const pressKept = (app: Answers, answer: Answer, asked: CountedQuestion) =>
  answer === 'Keep balance'
    ? app.keepKept(app.keepInput(asked))
    : app.acceptKept(app.acceptInput(asked));

/** What each answer leaves of Chequing: the balance on 25 Dec, and how many rows it wrote. */
const LEFT: Record<Answer, { balance: number; rows: number }> = {
  'Keep balance': { balance: 9000, rows: 1 },
  'Use new balance': { balance: 8500, rows: 0 },
};

/** The answer was taken: its figures stand, and nothing is asked any more. */
const answered = async (app: Answers, answer: Answer) => {
  expect(await app.balance(D25)).toBe(LEFT[answer].balance);
  expect(await app.kept()).toBe(LEFT[answer].rows);
  expect((await app.ask()).map(({ accountId }) => accountId)).not.toContain(CHQ);
};

const asking = async () => {
  const app = await openAnswers();
  await app.older();
  return { app, asked: await app.question() };
};

describe.each(BOTH)('%s', (answer) => {
  it('saves the answer', async () => {
    const { app, asked } = await asking();
    expect(await press(app, answer, asked)).toMatchObject({ kind: 'saved' });
    await answered(app, answer);
    expect(app.late).toEqual([]);
  });

  it('storage refuses, then recovers: saved once, and told', async () => {
    const { app, asked } = await asking();
    const before = await app.text();
    app.refuse();
    await pressKept(app, answer, asked);
    expect(await app.text()).toBe(before);
    expect(await app.kept()).toBe(0);
    await app.recover();
    expect(app.late.map(({ kind }) => kind)).toEqual(['saved']);
    await answered(app, answer);
    expect(app.database.tracker.getState().unsavedCount).toBe(0);
  });

  it('the answer is lost: written once', async () => {
    const { app, asked } = await asking();
    app.loseAnswer();
    await pressKept(app, answer, asked);
    await app.recover();
    expect(app.late.map(({ kind }) => kind)).toEqual(['saved']);
    await answered(app, answer);
  });

  it('pressed twice: written once', async () => {
    const { app, asked } = await asking();
    await press(app, answer, asked);
    await press(app, answer, asked);
    await answered(app, answer);
  });

  it('a tie on createdAt does not ask again', async () => {
    const { app, asked } = await asking();
    await app.client.transaction([
      { sql: "UPDATE entries SET created_at = 1001 WHERE kind = 'balance-correction'" },
    ]);
    await press(app, answer, asked);
    expect(await app.ask()).toEqual([]);
    expect(await app.ask()).toEqual([]);
  });

  it('then one more older Entry asks again, with the right figures', async () => {
    const { app, asked } = await asking();
    await press(app, answer, asked);
    await app.ask();
    await app.older(CHQ, 200);
    const again = await app.question();
    expect(again.counted).toBe(LEFT[answer].balance);
    expect(again.balanceOnDate).toBe(LEFT[answer].balance - 200);
  });
});

describe('the balance on the counted day changed before the write', () => {
  const changes = [
    ['an older Entry', undefined],
    ['an Entry of the counted day', D25],
  ] as const;
  describe.each(BOTH)('%s', (answer) => {
    it.each(changes)('%s: nothing is written, and the new figures are asked', async (_, day) => {
      const { app, asked } = await asking();
      const before = await app.text();
      if (day === undefined) await app.older(CHQ, 100);
      else await app.add(app.make(100, day));
      expect(await press(app, answer, asked)).toMatchObject({ kind: 'balance-changed' });
      expect(await app.text()).toBe(before);
      expect(await app.kept()).toBe(0);
      expect((await app.question()).balanceOnDate).toBe(8400);
      expect(app.database.tracker.getState().unsavedCount).toBe(0);
    });

    it('the same, while the write waited: told late', async () => {
      const { app, asked } = await asking();
      const before = await app.text();
      app.refuse();
      await pressKept(app, answer, asked);
      await app.older(CHQ, 100);
      await app.recover();
      expect(app.late.map(({ kind }) => kind)).toEqual(['balance-changed']);
      expect(await app.text()).toBe(before);
      expect(await app.kept()).toBe(0);
    });
  });
});

describe('two Accounts, answered one right after the other', () => {
  const twoAsked = async () => {
    const app = await openAnswers();
    await app.older(CHQ);
    await app.older(SAV);
    return { app, chq: await app.question(CHQ), sav: await app.question(SAV) };
  };

  it.each(BOTH)('%s for both: both land', async (answer) => {
    const { app, chq, sav } = await twoAsked();
    // Both plan from the same stored text, so the second write is refused and planned again.
    await act(() =>
      Promise.all(
        [chq, sav].map((asked) =>
          answer === 'Keep balance'
            ? app.raw.keep(app.keepInput(asked))
            : app.raw.accept(app.acceptInput(asked)),
        ),
      ),
    );
    if (answer === 'Keep balance') {
      // Before any read: neither row was written without its watch.
      const watched = [...(await app.stored()).values()].map(({ id }) => id);
      expect(watched.sort()).toEqual(['keep1', 'keep2']);
    }
    expect(await app.ask()).toEqual([]);
    expect(await app.kept()).toBe(answer === 'Keep balance' ? 2 : 0);
  });

  it.each(BOTH)('%s for both, kept until storage recovers: both land', async (answer) => {
    const { app, chq, sav } = await twoAsked();
    app.refuse();
    await pressKept(app, answer, chq);
    await pressKept(app, answer, sav);
    await app.recover();
    expect(app.late.map(({ kind }) => kind)).toEqual(['saved', 'saved']);
    expect(await app.ask()).toEqual([]);
    expect(await app.kept()).toBe(answer === 'Keep balance' ? 2 : 0);
  });

  it('answering one leaves the other', async () => {
    const { app, chq, sav } = await twoAsked();
    await app.keep(app.keepInput(chq));
    expect(await app.ask()).toEqual([sav]);
  });
});

describe('the check after the save fails', () => {
  it('"Keep balance": not checked, as for any correction', async () => {
    const { app, asked } = await asking();
    failReads(app.database.client, 'AS landed', 3, 1);
    await expect(press(app, 'Keep balance', asked)).rejects.toBeInstanceOf(UncheckedSaveError);
    expect(await app.kept()).toBe(1);
  });

  it('"Use new balance": not checked', async () => {
    const { app, asked } = await asking();
    failReads(app.database.client, 'FROM device_preferences WHERE key', 3, 2);
    await expect(press(app, 'Use new balance', asked)).rejects.toBeInstanceOf(UncheckedSaveError);
    expect(await app.ask()).toEqual([]);
  });

  it('after a kept "Use new balance": told once, then what it came to', async () => {
    const { app, asked } = await asking();
    app.refuse();
    await pressKept(app, 'Use new balance', asked);
    failReads(app.database.client, 'FROM device_preferences WHERE key', 3);
    await app.recover();
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(app.late).toEqual([{ kind: 'unchecked' }]);
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    expect(app.late.map(({ kind }) => kind)).toEqual(['unchecked', 'saved']);
  });
});

it('"Keep balance", then an older Entry before any read: asked', async () => {
  const { app, asked } = await asking();
  await press(app, 'Keep balance', asked);
  await app.older(CHQ, 200);
  expect(await app.question()).toMatchObject({ counted: 9000, balanceOnDate: 8800 });
});

it('after midnight a count dated today is still answered', async () => {
  const { app, asked } = await asking();
  const later = { ...app.keepInput(asked), keep: { question: asked, today: TODAY } };
  later.keep.today = '2026-12-27' as CivilDate;
  expect(await app.keep(later)).toMatchObject({ kind: 'saved' });
  expect(later.entry.id).toBe('keep1' as EntryId);
});
