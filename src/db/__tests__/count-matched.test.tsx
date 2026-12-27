/** #702: a hand count that matches ends the question, or leaves it for an earlier day. */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useCountMatched } from '../hooks/use-count-matched';
import { failReads } from '../testing/fail-reads';
import { wrapperFor } from '../testing/query-wrapper';
import { type Answers, CHQ, D20, D25, openAnswers, SAV, TODAY } from './counted-answer-setup';

async function asking() {
  const app = await openAnswers();
  await app.older();
  const { result } = renderHook(() => useCountMatched(), { wrapper: wrapperFor(app.database) });
  /** `seen`: what the dialog showed on that day, and so what was counted. */
  const match = async (countedOn = TODAY, accountId = CHQ, seen?: number) => {
    const stored = await app.balance(countedOn);
    return act(() => result.current({ accountId, countedOn, seen: seen ?? stored, today: TODAY }));
  };
  return { app, match };
}

/** Another Account's part of the text moves just before each of the next `times` writes. */
function moveOthers(app: Answers, times: number) {
  const works = app.client.transaction.bind(app.client);
  let sent = 0;
  app.client.transaction = async (statements) => {
    sent += 1;
    if (sent <= times) {
      await works([
        {
          sql: "UPDATE device_preferences SET value = json_set(value, '$.x', ?)",
          params: [sent],
        },
      ]);
    }
    await works(statements);
  };
  return () => sent;
}

describe('a count that matches', () => {
  it.each([D25, TODAY])('on %s, the counted day or later: the question ends', async (day) => {
    const { app, match } = await asking();
    await match(day);
    expect(await app.ask()).toEqual([]);
    expect(await app.kept()).toBe(0);
  });

  it('for an earlier day: the question stays, nothing is written', async () => {
    const { app, match } = await asking();
    const before = await app.text();
    await match(D20);
    expect(await app.text()).toBe(before);
    expect(await app.ask()).toHaveLength(1);
  });

  it('leaves the question of another Account', async () => {
    const { app, match } = await asking();
    await app.older(SAV);
    await match(TODAY, CHQ);
    expect((await app.ask()).map(({ accountId }) => accountId)).toEqual([SAV]);
  });

  it('a refused guard: read again and written once more', async () => {
    const { app, match } = await asking();
    const sent = moveOthers(app, 1);
    await match();
    expect(sent()).toBe(2);
    expect(await app.ask()).toEqual([]);
  });

  it('refused twice: no third try, and the question stays', async () => {
    const { app, match } = await asking();
    const sent = moveOthers(app, 5);
    await match();
    expect(sent()).toBe(2);
    expect(await app.ask()).toHaveLength(1);
  });

  it('storage refuses, then recovers', async () => {
    const { app, match } = await asking();
    app.refuse();
    await match();
    await app.recover();
    expect(await app.ask()).toEqual([]);
    expect(app.database.tracker.getState().unsavedCount).toBe(0);
  });

  it('kept, and the text moved meanwhile: written again once it is saved', async () => {
    const { app, match } = await asking();
    app.refuse();
    await match();
    await app.elsewhere(() =>
      app.client.transaction([
        { sql: "UPDATE device_preferences SET value = json_set(value, '$.x', 1)" },
      ]),
    );
    await app.recover();
    expect(await app.ask()).toEqual([]);
  });

  it('an older Entry right after the write is asked about', async () => {
    const { app, match } = await asking();
    const works = app.client.transaction.bind(app.client);
    app.client.transaction = async (statements) => {
      app.client.transaction = works;
      await works(statements);
      await app.older(CHQ, 200);
    };
    await match();
    expect(await app.question()).toMatchObject({ counted: 8500, balanceOnDate: 8300 });
  });

  it('an older Entry while the write waited is asked about', async () => {
    const { app, match } = await asking();
    app.refuse();
    await match();
    await app.older(CHQ, 200);
    await app.elsewhere(() =>
      app.client.transaction([
        { sql: "UPDATE device_preferences SET value = json_set(value, '$.x', 1)" },
      ]),
    );
    await app.recover();
    expect(await app.question()).toMatchObject({ counted: 8500, balanceOnDate: 8300 });
  });

  it('an older Entry that the count did not show leaves the question', async () => {
    const { app, match } = await asking();
    await app.older(CHQ, 200);
    await match(TODAY, CHQ, 8500);
    expect(await app.question()).toMatchObject({ counted: 9000, balanceOnDate: 8300 });
  });

  it('answered elsewhere while the write waited: the newer answer stands', async () => {
    const { app, match } = await asking();
    app.refuse();
    await match();
    await app.older(CHQ, 200);
    const asked = await app.question();
    await app.elsewhere(() =>
      app.client.transaction([
        {
          sql: "UPDATE device_preferences SET value = json_set(value, '$.chq[2]', ?)",
          params: [asked.next.sumBefore],
        },
      ]),
    );
    await app.recover();
    expect(await app.ask()).toEqual([]);
  });

  it('two matches, an older Entry between them: each ends its question', async () => {
    const { app, match } = await asking();
    await match();
    await app.older(CHQ, 200);
    expect(await app.question()).toMatchObject({ counted: 8500, balanceOnDate: 8300 });
    await match();
    expect(await app.ask()).toEqual([]);
    await app.older(CHQ, 100);
    expect(await app.question()).toMatchObject({ counted: 8300, balanceOnDate: 8200 });
  });

  it('no watch yet: no question, and the next older Entry is asked about', async () => {
    const { app, match } = await asking();
    await app.client.transaction([{ sql: 'DELETE FROM device_preferences' }]);
    await match();
    expect(await app.ask()).toEqual([]);
    await app.older(CHQ, 200);
    expect(await app.question()).toMatchObject({ counted: 8500, balanceOnDate: 8300 });
  });

  it('a read that fails: it resolves, and nothing is written', async () => {
    const { app, match } = await asking();
    const before = await app.text();
    failReads(app.database.client, 'WITH counts');
    await match();
    expect(await app.text()).toBe(before);
  });
});
