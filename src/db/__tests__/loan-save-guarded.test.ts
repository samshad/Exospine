// @vitest-environment node
import {
  answerLoanEdit,
  type CategoryId,
  checkLoanEdit,
  type CivilDate,
  type EntryId,
  type Loan,
  type LoanId,
  type MinorUnits,
  type SentLoanEdit,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient, SqlValue, Statement } from '../client/db-client';
import {
  type LoanEditBasis,
  loanEditMarked,
  loanEditStatements,
  readLoanEdit,
} from '../repositories/loan-save-repository';
import { removeInstallmentStatements } from '../repositories/loan-statements';
import {
  createLoanStatements,
  reorderLoansStatements,
  saveLoanStatements,
} from '../repositories/loan-writes-repository';
import { migrate } from '../schema/migrate';
import { testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { openInterestLoan } from './loan-action-setup';

const opened: DbClient[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((client) => client.close()));
});

const date = (value: string) => value as CivilDate;
const money = (value: number) => value as MinorUnits;
const LOAN = 'loan-1' as LoanId;
const START = date('2026-12-01');
/** The stored stamps. A clock at `BEHIND` was set back since. */
const STORED = 5000;
const BEHIND = 100;
const LATER = 9000;

const PLAN: Partial<Loan> = {
  principal: money(120000),
  planKind: 'installments',
  installmentCount: 4,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: date('2027-01-10'),
  monthlyPayment: money(30000),
  countedCategoryId: 'old' as CategoryId,
};
const FLEXIBLE: Partial<Loan> = {
  planKind: 'flexible',
  installmentCount: null,
  intervalCount: null,
  intervalUnit: null,
  firstDueDate: null,
  monthlyPayment: null,
};

const ids = (prefix: string) => {
  let n = 0;
  return () => `${prefix}-${String((n += 1))}` as EntryId;
};

/** $1,200 since 1 Dec 2026, by default over 4 Installments; `paid` marks the first one as paid. */
async function open(over: Partial<Loan> = {}, paid = false): Promise<DbClient> {
  const client = await createMemoryClient();
  opened.push(client);
  await migrate(client);
  await client.transaction(
    createLoanStatements(testLoan({ ...PLAN, ...over }), START, ids('row'), utcMillis(STORED)),
  );
  if (paid) {
    await client.transaction([{ sql: "UPDATE entries SET status = 'posted' WHERE id = 'row-2'" }]);
  }
  return client;
}

async function readNow(client: DbClient): Promise<LoanEditBasis> {
  const basis = await readLoanEdit(client, LOAN);
  if (basis === null) throw new Error('missing loan');
  return basis;
}

const everything = async (client: DbClient) => ({
  loans: await client.query('SELECT * FROM loans ORDER BY id'),
  entries: await client.query('SELECT * FROM entries ORDER BY id'),
  markers: await client.query('SELECT * FROM delete_markers ORDER BY id'),
});

/** What is stored, without the time of each Entry. */
async function rowsOf(client: DbClient) {
  const { loans, entries, markers } = await everything(client);
  return {
    loans,
    entries: entries.map((row) => ({ ...row, updated_at: null })),
    markers,
  };
}

/** One edit as the app will send it: checked, then planned on what was read. */
async function planEdit(
  client: DbClient,
  { startOn = START, ...change }: Partial<Loan> & { startOn?: CivilDate },
  now = LATER,
  groupId = 'edit',
) {
  const basis = await readNow(client);
  const wish = { loan: { ...basis.read.sums.loan, ...change }, startOn };
  const checked = checkLoanEdit(wish, basis.read, basis.lists);
  if (!checked.ok) throw new Error(JSON.stringify(checked.error));
  const written = checked.value;
  const env = { groupId, nextId: ids(groupId), now: utcMillis(now) };
  const statements = loanEditStatements(basis, { loan: written, startOn }, env);
  const sent: SentLoanEdit = { wish, first: basis.read, written, ownMarker: false };
  return { statements, basis, written, startOn, env, sent };
}

/** The same edit the way the editor saves it today. */
async function saveOldWay(client: DbClient, change: Parameters<typeof planEdit>[1]) {
  const { basis, written, startOn, env } = await planEdit(client, change);
  await client.transaction(
    saveLoanStatements(
      { current: basis.read.sums, loan: written, startOn, rows: basis.rows },
      env.groupId,
      ids(env.groupId),
      env.now,
    ),
  );
}

const EDITS: [string, Partial<Loan>, Parameters<typeof planEdit>[1]][] = [
  ['a name', {}, { name: 'Car' }],
  ['a note, on the Loan alone', {}, { note: 'Ask Sam' }],
  ['a new amount with a new split', {}, { principal: money(200000) }],
  ['a new count', {}, { installmentCount: 6 }],
  ['Installments to Flexible', {}, FLEXIBLE],
  ['Flexible to Installments', FLEXIBLE, PLAN],
  ['a start date', {}, { startOn: date('2026-11-15') }],
  ['a counted Category', {}, { countedCategoryId: 'new' as CategoryId }],
  ['a name and a Category', {}, { name: 'Car', countedCategoryId: 'new' as CategoryId }],
  ['a Category and a count', {}, { countedCategoryId: 'new' as CategoryId, installmentCount: 6 }],
];

describe.each([false, true])('an edit that nothing holds back (a payment made: %s)', (paid) => {
  it.each(EDITS)('row 1: %s is stored as today, and once', async (_name, over, change) => {
    const hasPlan = over.planKind !== 'flexible';
    const [now, before] = [await open(over, paid && hasPlan), await open(over, paid && hasPlan)];
    // A Subcategory on a waiting Installment goes with its Category, also under a new name.
    const sub = { sql: "UPDATE entries SET subcategory_id = 'sub' WHERE id = 'row-3'" };
    await now.transaction([sub]);
    await before.transaction([sub]);
    const { statements } = await planEdit(now, change);
    await now.transaction(statements);
    await saveOldWay(before, change);
    expect(await rowsOf(now)).toEqual(await rowsOf(before));

    const stored = await everything(now);
    await now.transaction(statements);
    expect(await everything(now)).toEqual(stored);
  });
});

const respread = { principal: money(200000), installmentCount: 6, name: 'Car' };
const flexible: Parameters<typeof planEdit>[1] = { ...FLEXIBLE, name: 'Car' };

/** Another edit that lands between the read and the write, on a clock that was set back. */
async function landFirst(client: DbClient, change: Partial<Loan>) {
  await client.transaction((await planEdit(client, change, BEHIND, 'other')).statements);
}

describe('an edit that something holds back', () => {
  it.each([
    ['new Installments', respread],
    ['no Installments', flexible],
    ['a Category', { countedCategoryId: 'new' as CategoryId }],
  ])(
    'row 13c, clock behind: another write lands first, nothing of %s is stored',
    async (_n, edit) => {
      const client = await open({}, true);
      const { statements } = await planEdit(client, edit, BEHIND);
      await landFirst(client, { note: 'Ask Sam' });
      const stored = await everything(client);
      // Both writes give the Loan the same stamp, so the stamp alone would let the rest through.
      expect(stored.loans[0]?.updated_at).toBe(STORED + 1);
      await client.transaction(statements);
      expect(await everything(client)).toEqual(stored);
    },
  );

  it('another write lands right after the first read, nothing of the edit is stored', async () => {
    const client = await open({}, true);
    let landed = false;
    // The first answer waits until the other write is stored, so the later reads see it.
    const landsBetween: DbClient = {
      ...client,
      query: async <Row extends Record<string, SqlValue>>(
        ...args: Parameters<DbClient['query']>
      ) => {
        const answer = await client.query<Row>(...args);
        if (!landed) {
          landed = true;
          await landFirst(client, { note: 'Ask Sam' });
        }
        return answer;
      },
    };
    const { statements } = await planEdit(landsBetween, respread);
    const stored = await everything(client);
    expect(stored.loans[0]).toMatchObject({ note: 'Ask Sam' });
    await client.transaction(statements);
    expect(await everything(client)).toEqual(stored);
  });

  it.each([
    ['changed', { sql: "UPDATE entries SET updated_at = updated_at + 1 WHERE id = 'row-3'" }],
    ['removed', { sql: "DELETE FROM entries WHERE id = 'row-3'" }],
  ] satisfies [string, Statement][])(
    'row 2: an Entry of the Loan is %s after the read, nothing is stored',
    async (_name, meanwhile) => {
      const client = await open();
      const { statements } = await planEdit(client, respread);
      await client.transaction([meanwhile]);
      const stored = await everything(client);
      await client.transaction(statements);
      expect(await everything(client)).toEqual(stored);
    },
  );

  it('row 4: sent again after one of its Installments was deleted, it does nothing', async () => {
    const client = await open();
    const { statements } = await planEdit(client, respread);
    await client.transaction(statements);
    const gone = [{ id: 'edit-1' as EntryId }];
    await client.transaction(
      removeInstallmentStatements(LOAN, gone, 'person', utcMillis(LATER + 1)),
    );
    const stored = await everything(client);
    expect(stored.entries.map((row) => row.id)).not.toContain('edit-1');
    await client.transaction(statements);
    expect(await everything(client)).toEqual(stored);
  });

  it('an interest Category and a name together reach a waiting row without interest', async () => {
    const client = await openInterestLoan();
    opened.push(client);
    await client.transaction([
      {
        sql: `UPDATE entries SET loan_interest_amount = NULL, category_id = NULL
          WHERE status = 'scheduled' AND occurred_on = '2027-01-10'`,
      },
    ]);
    const change = { name: 'Car', interestCategoryId: 'fees' as CategoryId };
    const { statements } = await planEdit(client, change);
    await client.transaction(statements);
    expect(
      await client.query(
        `SELECT title, category_id AS category, COUNT(*) AS n FROM entries
         WHERE status = 'scheduled' GROUP BY 1, 2 ORDER BY 2`,
      ),
    ).toEqual([
      { title: 'Car', category: null, n: 1 },
      { title: 'Car', category: 'fees', n: 11 },
    ]);
    const stored = await everything(client);
    await client.transaction(statements);
    expect(await everything(client)).toEqual(stored);
  });

  it('keeps the archived count that another write left', async () => {
    const client = await open();
    // Same stamp on purpose: only then does the edit still land.
    const { statements } = await planEdit(client, respread);
    await client.transaction([{ sql: 'UPDATE loans SET archived_installment_count = 3' }]);
    await client.transaction(statements);
    const { loans, entries } = await everything(client);
    expect(loans[0]).toMatchObject({ name: 'Car', archived_installment_count: 3 });
    expect(entries.filter((row) => row.status === 'scheduled')).toHaveLength(6);
  });
});

describe('the check after a write, on what is stored', () => {
  const back = { principal: money(120000) };
  const answerNow = async (client: DbClient, sent: SentLoanEdit) => {
    const { read, lists } = await readNow(client);
    const ownMarker = await loanEditMarked(client, 'edit');
    return answerLoanEdit({ ...sent, ownMarker }, read, lists);
  };

  it('row 3, 13: a landed edit is seen, by its fields or by its own marker', async () => {
    const client = await open();
    const { statements, sent } = await planEdit(client, respread);
    expect(await loanEditMarked(client, 'edit')).toBe(false);
    expect(await answerNow(client, sent)).toMatchObject({ answer: 'plan' });
    await client.transaction(statements);
    expect(await loanEditMarked(client, 'edit')).toBe(true);
    expect(await loanEditMarked(client, 'edi')).toBe(false);
    await client.transaction((await planEdit(client, { name: 'Bike' }, LATER + 1, 'b')).statements);
    expect(await answerNow(client, sent)).toEqual({ answer: 'landed' });
  });

  it('row 13b: landed and turned back is changed, also after the Loan was moved', async () => {
    const client = await open(FLEXIBLE);
    const { statements, sent } = await planEdit(client, { principal: money(150000) });
    await client.transaction(statements);
    await client.transaction((await planEdit(client, back, LATER + 1, 'back')).statements);
    const changed = { answer: 'refused', refusal: { reason: 'changed' } };
    expect(await answerNow(client, sent)).toEqual(changed);
    const other = testLoan({ ...FLEXIBLE, id: 'loan-2' as LoanId });
    await client.transaction(createLoanStatements(other, START, ids('second'), utcMillis(LATER)));
    const listed = [(await readNow(client)).read.sums.loan, { ...other, sortOrder: 1 }];
    await client.transaction(
      reorderLoansStatements(listed, [other.id, LOAN], utcMillis(LATER + 2)),
    );
    expect((await readNow(client)).read.sums.loan).toMatchObject({ ...back, sortOrder: 1 });
    expect(await answerNow(client, sent)).toEqual(changed);
  });
});
