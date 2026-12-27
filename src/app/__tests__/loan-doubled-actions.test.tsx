/** No Archive and no Respread on a Loan with two sets of Installments (#663). */
import {
  categorySeed,
  createMemoryClient,
  entrySeed,
  failReads,
  loanStatement,
  testCategory,
} from '@/db/testing';
import type { CategoryId, Entry, Loan } from '@/domain';
import {
  CAD,
  FOUR,
  planLoan,
  planOf,
  paid,
  principal,
} from '@/domain/loans/__tests__/loan-fault-fixtures';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const REPAID = testCategory({ id: 'repaid' as CategoryId, name: 'Loan payments', kind: 'income' });
const FAULTS_READ = 'FROM loans l JOIN entries e';
const cad = { currency: CAD };
/** One payment made: only such a Loan refuses its delete. */
const MADE = [principal(cad), paid('made', cad)];
const three = (time: number) => planOf(time, FOUR.slice(1), cad);
const DOUBLED = { loan: planLoan(cad), rows: [...MADE, ...three(1), ...three(1800439380000)] };
const HEALTHY = { loan: planLoan(cad), rows: [...MADE, ...three(1)] };
const PAGE = `/plan/loans/${planLoan().id}`;

/** Each screen with an Archive, how its button reads there, and how Delete does. */
const PLACES = [
  { place: 'the Loan page', path: PAGE, archive: 'Archive', remove: 'Delete' },
  { place: 'Edit loan', path: `${PAGE}/edit`, archive: 'Archive', remove: 'Delete' },
  {
    place: 'Manage loans',
    path: '/plan/loans/manage',
    archive: 'Archive loan',
    remove: 'Delete loan',
  },
] as const;

interface Stored {
  readonly loan: Loan;
  readonly rows: readonly Entry[];
}

/** Opens `path` over one stored Loan; `faults` counts how often the find was read. */
function open(path: string, { loan, rows }: Stored, failFind = false) {
  const faults = { read: 0 };
  const seed = [
    ...ONBOARDED,
    ...categorySeed([REPAID]),
    loanStatement({ ...loan, countedCategoryId: REPAID.id }),
    ...entrySeed([...rows]),
  ];
  renderApp({
    path,
    start: memoryStart(seed, undefined, async () => {
      const client = await createMemoryClient();
      if (failFind) failReads(client, FAULTS_READ, 100);
      const query = client.query.bind(client);
      client.query = async (sql, params) => {
        try {
          return await query(sql, params);
        } finally {
          if (sql.includes(FAULTS_READ)) faults.read += 1;
        }
      };
      return client;
    }),
  });
  return { user: userEvent.setup(), faults };
}

/** The find was read and every other read had time to land. */
async function settle(faults: { read: number }) {
  await waitFor(() => {
    expect(faults.read).toBeGreaterThan(0);
  });
  await new Promise((resolve) => setTimeout(resolve, 100));
}

/** Presses Delete, which a Loan with Entries refuses, and hands back the dialog. */
async function refusedDelete(user: ReturnType<typeof userEvent.setup>, name: string) {
  const remove = await screen.findByRole('button', { name });
  await waitFor(() => {
    expect(remove).toBeEnabled();
  });
  await user.click(remove);
  return screen.findByRole('dialog', { name: 'Can\'t delete "Loan to Sam"' });
}

describe.each(PLACES)('$place', ({ path, archive, remove }) => {
  it('offers no Archive on a doubled Loan', async () => {
    const { faults } = open(path, DOUBLED);
    await screen.findByRole('button', { name: remove });
    await settle(faults);
    expect(screen.queryByRole('button', { name: archive })).toBeNull();
  });

  it('offers no "Archive instead" on a doubled Loan', async () => {
    const { user, faults } = open(path, DOUBLED);
    await screen.findByRole('button', { name: remove });
    await settle(faults);
    const refused = await refusedDelete(user, remove);
    expect(within(refused).getByRole('button', { name: 'Cancel' })).toBeVisible();
    expect(within(refused).queryByRole('button', { name: 'Archive instead' })).toBeNull();
  });

  it('offers both on a healthy Loan', async () => {
    const { user, faults } = open(path, HEALTHY);
    await screen.findByRole('button', { name: remove });
    await settle(faults);
    expect(screen.getByRole('button', { name: archive })).toBeEnabled();
    const refused = await refusedDelete(user, remove);
    await user.click(within(refused).getByRole('button', { name: 'Archive instead' }));
    expect(await screen.findByRole('dialog', { name: 'Archive loan?' })).toBeVisible();
  });

  it('offers Archive as before when the find cannot be read', async () => {
    const { faults } = open(path, DOUBLED, true);
    await screen.findByRole('button', { name: remove });
    await settle(faults);
    expect(screen.getByRole('button', { name: archive })).toBeEnabled();
  });
});

describe('Respread on the Loan page', () => {
  it.each([
    { state: 'a doubled Loan', stored: DOUBLED, failFind: false, shown: 0 },
    { state: 'a healthy Loan', stored: HEALTHY, failFind: false, shown: 1 },
    { state: 'a Loan whose find cannot be read', stored: DOUBLED, failFind: true, shown: 1 },
  ])('$state: $shown button', async ({ stored, failFind, shown }) => {
    const { faults } = open(PAGE, stored, failFind);
    await screen.findByRole('button', { name: 'Record Payment' });
    await settle(faults);
    expect(screen.queryAllByRole('button', { name: 'Respread' })).toHaveLength(shown);
  });
});

it('still offers Restore on an archived Loan with two sets', async () => {
  open(PAGE, { ...DOUBLED, loan: { ...DOUBLED.loan, isArchived: true } });
  const restore = await screen.findByRole('button', { name: 'Restore' });
  await waitFor(() => {
    expect(restore).toBeEnabled();
  });
});
