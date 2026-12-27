import { buildDeleteBundle, utcMillis } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { getEntry } from '../repositories/entries-repository';
import { unchangedSinceNow } from '../repositories/guarded-delete-statements';
import {
  deleteLoanStatements,
  listUnusedLoanEntries,
} from '../repositories/loan-delete-repository';
import { getLoan } from '../repositories/loans-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { byHand, financedLoan, fromRate, openSaveApp } from './store-financed-save-setup';

const LOAN_ID = financedLoan().id;

type App = Awaited<ReturnType<typeof openSaveApp>>;

/** A created Loan, and an edit of its tax that the storage refused and the tracker keeps. */
async function held() {
  const app = await openSaveApp();
  await app.create(financedLoan(), fromRate());
  app.disk.failing = true;
  await expect(app.save(financedLoan(), byHand(10000))).rejects.toThrow('Not saved yet');
  app.disk.failing = false;
  return app;
}

/** Another tab deletes the whole Loan. */
async function deleteLoan({ client }: App) {
  const found = await getLoan(client, LOAN_ID);
  if (found === null) throw new Error('no loan');
  const unchanged = await unchangedSinceNow(client, 'loans', LOAN_ID);
  await client.transaction(
    deleteLoanStatements(
      found.loan,
      await listUnusedLoanEntries(client, LOAN_ID),
      utcMillis(Date.now()),
      'g',
      unchanged,
    ),
  );
}

/** Another tab deletes the start row alone. */
async function deleteStart({ client }: App) {
  const [row] = await client.query<{ id: string }>(
    `SELECT id FROM entries WHERE kind = 'loan-principal'`,
  );
  const entry = row && (await getEntry(client, row.id as never));
  if (!entry) throw new Error('no start row');
  const bundle = buildDeleteBundle(
    [{ type: 'entry', entry, categoryName: null }],
    utcMillis(Date.now()),
    'g',
  );
  await client.transaction(deleteBundleStatements(bundle));
}

const principals = ({ client }: App) =>
  client.query(`SELECT tax_amount FROM entries WHERE kind = 'loan-principal'`);

describe('a held tax save whose rows are deleted before the retry (#710)', () => {
  it('brings no Loan back, and tells the refusal', async () => {
    const app = await held();
    await deleteLoan(app);
    await act(() => app.tracker.flush());
    expect(await getLoan(app.client, LOAN_ID)).toBeNull();
    expect(await app.client.query('SELECT id FROM entries')).toEqual([]);
    expect(app.late).toEqual([{ kind: 'refused', refusal: { reason: 'gone' } }]);
    expect(app.tracker.getState().unsavedCount).toBe(0);
  });

  it('brings no start row back, and tells the refusal', async () => {
    const app = await held();
    await deleteStart(app);
    await act(() => app.tracker.flush());
    expect(await principals(app)).toEqual([]);
    expect(app.late).toEqual([{ kind: 'refused', refusal: { reason: 'changed' } }]);
    expect(app.tracker.getState().unsavedCount).toBe(0);
  });
});
