/**
 * Many payments of one Loan of 1000.00 (8 x 125.00), all kept by the Save Tracker, each planned
 * before another landed: every payment that lands changes the Loan and holds the others back.
 */
import type { EntryId } from '@/domain';
import { act } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import type { SqlValue } from '../client/db-client';
import { type OnHeldBack, payInstallment } from '../hooks/pay-installment';
import { WAITING_OF_LOAN } from '../repositories/loan-statements';
import { PAYMENT_CHECK } from '../testing/fail-reads';
import { keptThenSaved, payer, setUp, TODAY, undoable } from './installment-race-setup';
import { INSTALLMENTS, LOAN } from './loan-action-setup';

const WAYS = ['Record payment', 'Pay now', 'Pay all due or Auto-pay'] as const;
type Way = (typeof WAYS)[number];
type Setup = Awaited<ReturnType<typeof setUp>>;

const ONE = 12500;
const times = (n: number, amount = ONE) => Array.from({ length: n }, () => amount);

/** The Loan, and `n` presses of one `way`; `ends` is what became of each: 1 written, or why not. */
async function many(way: Way, n: number, amount = ONE) {
  const setup = await setUp(undefined, { ...INSTALLMENTS, installmentCount: 8 });
  const rows = await setup.db.query<{ id: EntryId }>(
    `SELECT id FROM entries WHERE status = 'scheduled' ORDER BY occurred_on`,
  );
  const refused: Parameters<OnHeldBack>[0][] = [];
  const payers = rows.slice(0, n).map(({ id }) => {
    const paying = way === 'Record payment' ? setup.first.id : id;
    return { paying, ...payer(setup.database, paying) };
  });
  const presses = payers.map(({ paying, press }) => (): Promise<unknown> => {
    if (way !== 'Pay all due or Auto-pay') return press(way === 'Pay now', amount);
    const input = {
      loanId: LOAN,
      seen: null,
      amount,
      date: TODAY,
      today: TODAY,
      accountId: null,
      paying,
    };
    return payInstallment(setup.database, input, (why) => refused.push(why));
  });
  const ends = () => [
    ...payers.flatMap(({ late }) => late.map(undoable)),
    ...payers.flatMap(({ said }) => times(said.notRecorded).map(() => 'not-recorded')),
    ...refused,
  ];
  const quiet = () => act(() => new Promise<void>((done) => setTimeout(done, 200)));
  return { ...setup, setup, presses, ends, quiet };
}

/**
 * The check of a payment that landed is answered only after the check of every other one that
 * still waits, and before any of those reads the Loan again.
 */
function answerLandingsLast({ database: { client } }: Setup, n: number) {
  const query = client.query.bind(client);
  const holding = new Set<{ left: number; free: () => void; freed: Promise<void> }>();
  let landed = 0;
  client.query = async <Row extends Record<string, SqlValue>>(
    sql: string,
    params?: Parameters<typeof query>[1],
  ) => {
    if (sql.includes(WAITING_OF_LOAN)) {
      await Promise.all([...holding].map(({ freed }) => freed));
      // The landing is noted before this read starts.
      await new Promise((go) => setTimeout(go));
    }
    const rows = await query<Row>(sql, params);
    if (!sql.includes(PAYMENT_CHECK)) return rows;
    for (const one of holding) {
      one.left -= 1;
      if (one.left === 0) one.free();
    }
    const [answer] = rows as unknown as { n: number }[];
    if (answer?.n !== 1) return rows;
    landed += 1;
    if (landed === n) return rows;
    let free: () => void = () => undefined;
    const freed = new Promise<void>((go) => {
      // The timer frees it when another one landed meanwhile and answers no more.
      const timer = setTimeout(go, 100);
      free = () => {
        clearTimeout(timer);
        setTimeout(go);
      };
    });
    const mine = { left: n - landed, free, freed };
    holding.add(mine);
    await freed;
    holding.delete(mine);
    return rows;
  };
}

/** Another tab saves the Loan right before each write of a payment. */
function changeBeforeEachPayment({ db }: Setup) {
  const works = db.transaction.bind(db);
  let tries = 0;
  db.transaction = async (statements) => {
    if (statements.some(({ sql }) => sql.includes('INSERT INTO entries'))) {
      tries += 1;
      await works([{ sql: `UPDATE loans SET updated_at = updated_at + 1 WHERE id = '${LOAN}'` }]);
    }
    await works(statements);
  };
  return () => tries;
}

it.each(WAYS.flatMap((way) => [6, 8].map((n) => [way, n] as const)))(
  '%s, %i kept while storage refused: each is recorded once',
  async (way, n) => {
    const kept = await many(way, n);
    await keptThenSaved(kept.setup, kept.presses);
    await vi.waitFor(async () => {
      const ended = (await kept.payments()).length + kept.ends().filter((end) => end !== 1).length;
      expect(ended).toBe(n);
    });
    await kept.quiet();
    expect(kept.ends().filter((end) => end !== 1)).toEqual([]);
    expect(await kept.payments()).toEqual(times(n));
    expect(await kept.waiting()).toEqual(times(8 - n));
    expect(kept.database.tracker.getState().unsavedCount).toBe(0);
    expect(await kept.lostAtNextStart()).toBe(0);
  },
);

it.each(['Record payment', 'Pay now'] as const)(
  '%s, 8 kept, the check of each landed one answered last: each is recorded once',
  async (way) => {
    const kept = await many(way, 8);
    answerLandingsLast(kept.setup, 8);
    await keptThenSaved(kept.setup, kept.presses);
    await vi.waitFor(
      () => {
        expect(kept.ends()).toHaveLength(8);
      },
      { timeout: 3000 },
    );
    expect(kept.ends()).toEqual(times(8, 1));
    expect(await kept.payments()).toEqual(times(8));
    expect(await kept.waiting()).toEqual([]);
  },
);

it('a Loan changed elsewhere stops each payment at 5 plans, whatever landed before its press', async () => {
  const kept = await many('Record payment', 4);
  for (const press of kept.presses.slice(0, 2)) await act(press);
  const tries = changeBeforeEachPayment(kept.setup);
  await keptThenSaved(kept.setup, kept.presses.slice(2));
  await vi.waitFor(() => {
    expect(kept.ends()).toHaveLength(2);
  });
  await kept.quiet();
  expect(kept.ends()).toEqual(['not-recorded', 'not-recorded']);
  expect(tries()).toBe(10);
  expect(await kept.payments()).toEqual(times(2));
});

it.each([
  [16000, 6, 4000, 'above-remaining'],
  [20000, 5, 0, 'settled'],
  [30000, 3, 10000, 'above-remaining'],
])(
  '8 kept of %i, only %i fit: the rest is refused with its reason, never overpaid',
  async (amount, fit, left, reason) => {
    const kept = await many('Record payment', 8, amount);
    await keptThenSaved(kept.setup, kept.presses);
    await vi.waitFor(() => {
      expect(kept.ends()).toHaveLength(8);
    });
    const why = kept.ends().filter((end) => end !== 1);
    expect(why).toEqual(Array.from({ length: 8 - fit }, () => reason));
    expect(await kept.payments()).toEqual(times(fit, amount));
    expect((await kept.waiting()).reduce((total, one) => total + one, 0)).toBe(left);
  },
);

it('8 kept whose write landed but lost its answer: each is recorded once', async () => {
  const kept = await many('Record payment', 8);
  const works = kept.db.transaction.bind(kept.db);
  kept.db.transaction = async (statements) => {
    await works(statements);
    throw new Error('no answer');
  };
  await act(async () => {
    for (const press of kept.presses) await expect(press()).rejects.toThrow('Not saved yet');
  });
  kept.db.transaction = works;
  await act(() => kept.database.tracker.flush());
  await vi.waitFor(() => {
    expect(kept.ends()).toEqual(times(8, 1));
  });
  expect(await kept.payments()).toEqual(times(8));
  expect(await kept.lostAtNextStart()).toBe(0);
});

it('Auto-pay kept alone is written during "Use here"', async () => {
  const { setup, handOver, payments, lostAtNextStart } = await many('Record payment', 0);
  const input = {
    loanId: LOAN,
    seen: null,
    amount: ONE,
    date: TODAY,
    today: TODAY,
    accountId: null,
  };
  setup.disk.failing = true;
  await act(async () => {
    const auto = payInstallment(setup.database, { ...input, paying: setup.first.id });
    await expect(auto).rejects.toThrow('Not saved yet');
  });
  setup.disk.failing = false;
  await act(() => handOver());
  expect(await payments()).toEqual([ONE]);
  expect(await lostAtNextStart()).toBe(0);
});

it.each([
  ['storage works again', Infinity, 8],
  ['storage refuses again after the third payment', 3, 3],
])('"Use here" while 8 are kept, %s: none twice, none silent', async (_when, most, paid) => {
  const kept = await many('Record payment', 8);
  kept.disk.failing = true;
  await act(async () => {
    for (const press of kept.presses) await expect(press()).rejects.toThrow('Not saved yet');
  });
  kept.disk.failing = false;
  const works = kept.db.transaction.bind(kept.db);
  kept.db.transaction = async (statements) => {
    if ((await kept.payments()).length >= most) throw new Error('disk busy');
    await works(statements);
  };
  await act(() => kept.handOver());
  kept.db.transaction = works;
  expect(await kept.payments()).toEqual(times(paid));
  expect(await kept.lostAtNextStart()).toBe(8 - paid);
});
