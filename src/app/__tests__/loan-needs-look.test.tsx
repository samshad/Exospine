/** "Needs a look" on the card of a Loan that is stored wrong (#663). */
import {
  categorySeed,
  createMemoryClient,
  entrySeed,
  failReads,
  loanStatement,
  testCategory,
} from '@/db/testing';
import type { CategoryId, Entry, EntryId, Loan, LoanId } from '@/domain';
import {
  CAD,
  FOUR,
  planLoan,
  planOf,
  principal,
  STORED,
} from '@/domain/loans/__tests__/loan-fault-fixtures';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const REPAID = testCategory({ id: 'repaid' as CategoryId, name: 'Loan payments', kind: 'income' });
const FAULTS_READ = 'FROM loans l JOIN entries e';
const LOOK = 'Needs a look';
const cad = { currency: CAD };

/** One stored Loan under a name and ids of its own, so several can stand side by side. */
function named(name: string, { loan, rows }: { loan: Loan; rows: readonly Entry[] }) {
  const id = name as LoanId;
  return [
    loanStatement({ ...loan, id, name, isPinned: true, countedCategoryId: REPAID.id }),
    ...entrySeed(rows.map((row) => ({ ...row, id: `${name}-${row.id}` as EntryId, loanId: id }))),
  ];
}

function open(path: string, failFind = false) {
  const finds: string[] = [];
  const seed = [
    ...ONBOARDED,
    ...categorySeed([REPAID]),
    ...named('Doubled', STORED.doubledRespread),
    ...named('Mixed', STORED.mixedSide),
    ...named('Healthy', {
      loan: planLoan(cad),
      rows: [principal(cad), ...planOf(1, FOUR, cad)],
    }),
  ];
  renderApp({
    path,
    start: memoryStart(seed, undefined, async () => {
      const client = await createMemoryClient();
      if (failFind) failReads(client, FAULTS_READ, 100);
      const query = client.query.bind(client);
      client.query = (sql, params) => {
        if (sql.includes(FAULTS_READ)) finds.push(sql);
        return query(sql, params);
      };
      return client;
    }),
  });
  return finds;
}

const card = async (name: string) => {
  const found = (await screen.findByText(name)).closest('li');
  if (found === null) throw new Error(`no card for ${name}`);
  return within(found);
};

describe.each([
  { place: 'the Loan list', path: '/plan/loans' },
  { place: 'the Loans of the Plan page', path: '/plan' },
])('$place', ({ path }) => {
  it('says so in words for both faults, on no healthy Loan, and adds no button', async () => {
    const finds = open(path);
    for (const name of ['Doubled', 'Mixed']) {
      const faulty = await card(name);
      expect(await faulty.findByText(LOOK)).toBeVisible();
      expect(faulty.queryByRole('button')).toBeNull();
      expect(faulty.getAllByRole('link')).toHaveLength(1);
    }
    expect((await card('Healthy')).queryByText(LOOK)).toBeNull();
    // The whole list in one read, never one for each card.
    expect(finds.length).toBeGreaterThan(0);
    expect(finds.filter((sql) => sql.includes('l.id = ?'))).toEqual([]);
  });

  it('shows the cards as before when the find cannot be read', async () => {
    const finds = open(path, true);
    await card('Doubled');
    await waitFor(() => {
      expect(finds.length).toBeGreaterThan(0);
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByText(LOOK)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
