/** Answers the reads after a write one at a time, and notes any render of the start-gone lock. */
import type { DbClient } from '@/db/client/db-client';

import { START_GONE_TEXT } from './loan-start-gone';

export type Read = 'loan' | 'kinds' | 'due' | 'rows';
export type Order = 'loan first' | 'loan last';

/**
 * How the client receives the reads: the Loan itself, the two sums it waits for before it settles
 * (entries per kind, next due date), and the rows the form is made from.
 */
const READS: Record<Read, RegExp> = {
  loan: /^SELECT id, name, direction, principal,.*\bFROM loans\b/,
  kinds: /^SELECT e\.loan_id AS loan_id, e\.kind AS kind/,
  due: /^SELECT loan_id, MIN/,
  rows: /^SELECT id, kind, amount, occurred_on, loan_interest_amount,.*\bFROM entries\b/,
};

/** The reads the Loan is made from. They are let go together. */
const LOAN_SIDE: readonly (Read | undefined)[] = ['loan', 'kinds', 'due'];

type Row = Record<string, string | number | null>;

/**
 * From the first write after `arm` on, every answer is kept back until `drain` lets it go. Each
 * read still runs on the real database when it is asked; only its answer waits. `tap` goes to
 * `openStored`.
 *
 * All reads wait, not only the named ones: holding back one of them alone does not give a page
 * where the Loan is new and the rows old or the other way round, because the app applies reads in
 * groups.
 */
export function holdAfterWrite() {
  const answers: Record<Read, Row[][]> = { loan: [], kinds: [], due: [], rows: [] };
  const waiting: { kind: Read | undefined; done: () => void }[] = [];
  let armed = false;
  let written = false;
  let holding = true;

  const tap = (client: DbClient) => {
    const query = client.query.bind(client);
    const transaction = client.transaction.bind(client);
    client.transaction = (statements, options) => {
      const done = transaction(statements, options);
      written ||= armed;
      return done;
    };
    client.query = async <R extends Row>(sql: string, params?: Parameters<typeof query>[1]) => {
      const text = sql.replace(/\s+/g, ' ').trim();
      const kind = (Object.keys(READS) as Read[]).find((name) => READS[name].test(text));
      const afterWrite = written;
      const answer = await query<R>(sql, params);
      if (!afterWrite) return answer;
      if (kind !== undefined) answers[kind].push(answer);
      if (holding) await new Promise<void>((done) => waiting.push({ kind, done }));
      return answer;
    };
  };

  return {
    tap,
    arm: () => {
      armed = true;
    },
    /** The rows that the reads of this kind, asked after the write, got from the database. */
    answered: (kind: Read) => answers[kind].flat(),
    /** How many reads of this kind were asked after the write. */
    asked: (kind: Read) => answers[kind].length,
    held: () => waiting.length,
    /**
     * Lets one answer go, then `settle`, until none is left. With 'loan first' a waiting read of
     * the Loan side (the Loan and its sums) always goes next; with 'loan last' one goes only when
     * nothing else waits.
     */
    drain: async (order: Order, settle: () => Promise<void>) => {
      while (waiting.length > 0) {
        const at = waiting.findIndex(
          (read) => LOAN_SIDE.includes(read.kind) === (order === 'loan first'),
        );
        const [next] = waiting.splice(Math.max(at, 0), 1);
        next?.done();
        await settle();
      }
      holding = false;
    },
  };
}

const LOCKED = '[data-testid="loan-amount-readonly"]';

function showsLock(node: Node): boolean {
  if (node.textContent?.includes(START_GONE_TEXT) === true) return true;
  return node instanceof Element && (node.matches(LOCKED) || node.querySelector(LOCKED) !== null);
}

/** The amounts that the locked amounts at or under this node show. */
function lockedAmounts(node: Node): string[] {
  if (!(node instanceof Element)) return [];
  const locks = [...node.querySelectorAll(LOCKED)];
  if (node.matches(LOCKED)) locks.push(node);
  return locks.map((lock) => /\d[\d,]*\.\d{2}/.exec(lock.textContent)?.[0] ?? lock.textContent);
}

/**
 * Watches every change of the page from now on. A node that came and went again between two looks
 * is still in the records, so one render is enough to be noted, with the amount it showed.
 */
export function recordLock() {
  let seen = showsLock(document.body);
  const amounts = new Set(lockedAmounts(document.body));
  const note = (records: readonly MutationRecord[]) => {
    for (const record of records) {
      // The target of a child change holds much more than what changed: only its own nodes count.
      const changed =
        record.type === 'childList'
          ? [...record.addedNodes, ...record.removedNodes]
          : [record.target];
      if (changed.some(showsLock) || record.oldValue?.includes(START_GONE_TEXT) === true) {
        seen = true;
      }
      for (const amount of changed.flatMap(lockedAmounts)) amounts.add(amount);
    }
    if (showsLock(document.body)) seen = true;
    for (const amount of lockedAmounts(document.body)) amounts.add(amount);
  };
  const observer = new MutationObserver(note);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    characterDataOldValue: true,
    attributes: true,
    attributeFilter: ['data-testid'],
  });
  return {
    sawLock: () => {
      note(observer.takeRecords());
      return seen;
    },
    /** The locked amounts noted so far, each once, in the order they were first seen. */
    amounts: () => [...amounts],
    stop: () => {
      observer.disconnect();
    },
  };
}
