import {
  type Account,
  type AccountClosePlan,
  type AccountId,
  buildDeleteBundle,
  type CurrencyCode,
  EMPTY_CLOSE_PLAN,
  type EntryId,
  type LoanId,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { useConfirmMainCurrency } from '../hooks/use-main-currency';
import { useSetMainCurrency } from '../hooks/use-set-main-currency';
import {
  useCloseAccount,
  useUndoCloseAccount,
  useUpdateAccount,
} from '../hooks/use-account-writes';
import { useUpdateFormattingSettings } from '../hooks/use-formatting-settings';
import { createAccountStatements, listAccounts } from '../repositories/accounts-repository';
import { getEntry } from '../repositories/entries-repository';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { getFormattingSettings, getMainCurrency } from '../repositories/settings-repository';
import { saveKeys } from '../save/save-keys';
import { type Database, startDatabase } from '../startup/start-database';
import { createMemoryClient, createMemoryStorage, fixedOwnership } from '../testing';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

type MemoryClient = Awaited<ReturnType<typeof createMemoryClient>>;

interface Rig {
  database: Database;
  control: { failing: boolean };
  /** Batches that reached the database, in order. */
  saved: (readonly Statement[])[];
  wrapper: (props: { children: ReactNode }) => ReactNode;
}

/** A real in-memory database whose transactions fail while `control.failing` is set. */
async function openRig(): Promise<Rig> {
  const control = { failing: false };
  const saved: (readonly Statement[])[] = [];
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: async (): Promise<MemoryClient> => {
      const real = await createMemoryClient();
      return {
        ...real,
        transaction: async (statements) => {
          if (control.failing) throw new Error('disk full');
          await real.transaction(statements);
          saved.push(statements);
        },
      };
    },
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  const wrapper = wrapperFor(result.database);
  return { database: result.database, control, saved, wrapper };
}

const account: Account = {
  id: 'a1' as AccountId,
  name: 'Chequing',
  type: 'checking',
  last4: null,
  currency: 'CAD' as CurrencyCode,
  defaultBookId: null,
  colour: null,
  sortOrder: 0,
  isDefault: false,
  isClosed: false,
};

async function withAccount(): Promise<Rig> {
  const rig = await openRig();
  await rig.database.tracker.write(
    saveKeys.account(account.id),
    createAccountStatements(account, null, utcMillis(1)),
  );
  rig.saved.length = 0;
  return rig;
}

/** Runs a write that fails to save on the first try; the tracker keeps it. */
async function writeWhileFailing<Input>(
  run: (input: Input) => Promise<unknown>,
  input: Input,
): Promise<void> {
  await act(async () => {
    await run(input).catch(() => undefined);
  });
}

describe('one save key per action', () => {
  it('keeps a pending rename when the Account is closed before it saves', async () => {
    const rig = await withAccount();
    const { result } = renderHook(
      () => ({ update: useUpdateAccount(), close: useCloseAccount() }),
      {
        wrapper: rig.wrapper,
      },
    );
    rig.control.failing = true;
    await writeWhileFailing(result.current.update.mutateAsync, { ...account, name: 'Renamed' });
    await writeWhileFailing(result.current.close.mutateAsync, {
      account,
      primaryId: null,
      plan: EMPTY_CLOSE_PLAN,
      viewedBookId: null,
    });

    rig.control.failing = false;
    expect(await rig.database.tracker.flush()).toBe(true);

    const [saved] = (await listAccounts(rig.database.client)).filter((a) => a.id === account.id);
    expect(saved?.name).toBe('Renamed');
    expect(saved?.isClosed).toBe(true);
  });

  it('keeps a pending close and its Undo, in that order', async () => {
    const rig = await withAccount();
    const { result } = renderHook(
      () => ({ close: useCloseAccount(), undo: useUndoCloseAccount() }),
      {
        wrapper: rig.wrapper,
      },
    );
    rig.control.failing = true;
    await writeWhileFailing(result.current.close.mutateAsync, {
      account,
      primaryId: null,
      plan: EMPTY_CLOSE_PLAN,
      viewedBookId: null,
    });
    await writeWhileFailing(result.current.undo.mutateAsync, {
      accountId: account.id,
      previousPrimary: null,
      plan: EMPTY_CLOSE_PLAN,
      groupId: 'g',
    });

    rig.control.failing = false;
    expect(await rig.database.tracker.flush()).toBe(true);

    expect(rig.saved).toHaveLength(2);
    const [saved] = (await listAccounts(rig.database.client)).filter((a) => a.id === account.id);
    expect(saved?.isClosed).toBe(false);
  });

  it('closes with its plan in one batch, nothing half done, and Undo reverses it once (stories 117-119)', async () => {
    const rig = await withAccount();
    const savings: Account = { ...account, id: 'b1' as AccountId, name: 'Savings' };
    const [out, into] = testTransfer('t', account.id, savings.id, { status: 'scheduled' });
    const move = testEntry({ id: 'mv' as EntryId, accountId: account.id, status: 'scheduled' });
    await rig.database.tracker.write(saveKeys.account(savings.id), [
      ...createAccountStatements(savings, null, utcMillis(1)),
      ...entrySeed([move, out, into]),
    ]);
    rig.saved.length = 0;
    const plan: AccountClosePlan = {
      moves: [{ ids: [move.id], from: account.id, to: savings.id }],
      stops: [[out, into]],
    };
    const { result } = renderHook(
      () => ({ close: useCloseAccount(), undo: useUndoCloseAccount() }),
      { wrapper: rig.wrapper },
    );
    const client = rig.database.client;
    const state = async () => ({
      closed: (await listAccounts(client)).find((a) => a.id === account.id)?.isClosed,
      moved: (await getEntry(client, move.id))?.accountId,
      stopped: (await getEntry(client, out.id)) === null,
    });

    rig.control.failing = true;
    await writeWhileFailing(result.current.close.mutateAsync, {
      account,
      primaryId: null,
      plan,
      viewedBookId: null,
    });
    expect(await state()).toEqual({ closed: false, moved: account.id, stopped: false });

    rig.control.failing = false;
    expect(await rig.database.tracker.flush()).toBe(true);
    expect(rig.saved).toHaveLength(1);
    expect(await state()).toEqual({ closed: true, moved: savings.id, stopped: true });
    const [bin] = await listAllBinItems(client);
    expect(bin?.title).toBe('Chequing → Savings');

    await act(async () => {
      await result.current.undo.mutateAsync({
        accountId: account.id,
        previousPrimary: null,
        plan,
        groupId: bin?.groupId ?? '',
      });
    });
    expect(rig.saved).toHaveLength(2);
    expect(await state()).toEqual({ closed: false, moved: account.id, stopped: false });
    expect(await listAllBinItems(client)).toEqual([]);
  });

  it('Close Undo puts the moved Loan and the binned Goal waiting Entries back', async () => {
    const rig = await withAccount();
    const client = rig.database.client;
    const savings: Account = { ...account, id: 'b1' as AccountId, name: 'Savings' };
    const loan = testLoan({ id: 'l1' as LoanId, accountId: account.id, startMode: 'account' });
    const due = testEntry({
      id: 'i1' as EntryId,
      kind: 'loan-payment',
      loanId: loan.id,
      accountId: account.id,
      status: 'scheduled',
    });
    const goal = testGoal();
    const saving = testEntry({
      id: 'g1' as EntryId,
      accountId: account.id,
      goalId: goal.id,
      status: 'scheduled',
    });
    await rig.database.tracker.write(saveKeys.account(savings.id), [
      ...createAccountStatements(savings, null, utcMillis(1)),
      loanStatement(loan),
      goalStatement(goal),
      ...entrySeed([due, saving]),
    ]);
    const bundle = buildDeleteBundle(
      [{ type: 'goal', goal, entries: [saving] }],
      utcMillis(2),
      'gd',
    );
    await rig.database.tracker.write(saveKeys.accountAction('bin'), deleteBundleStatements(bundle));
    const plan: AccountClosePlan = {
      moves: [{ ids: [due.id], from: account.id, to: savings.id }],
      stops: [],
    };
    const { result } = renderHook(
      () => ({ close: useCloseAccount(), undo: useUndoCloseAccount() }),
      { wrapper: rig.wrapper },
    );
    const state = async () => {
      const [item] = await listAllBinItems(client);
      const [row] = await client.query<{ account_id: string }>('SELECT account_id FROM loans');
      return {
        loan: row?.account_id,
        goal: item?.payload.type === 'goal' ? item.payload.entries.length : null,
      };
    };

    const closed = await act(() =>
      result.current.close.mutateAsync({ account, primaryId: null, plan, viewedBookId: null }),
    );
    expect(await state()).toEqual({ loan: savings.id, goal: 0 });
    await act(async () => {
      await result.current.undo.mutateAsync({
        accountId: account.id,
        previousPrimary: null,
        plan,
        groupId: closed.groupId,
        before: closed.before,
      });
    });
    expect(await state()).toEqual({ loan: account.id, goal: 1 });
  });

  it('keeps two pending Formatting changes to different fields', async () => {
    const rig = await openRig();
    const { result } = renderHook(() => useUpdateFormattingSettings(), { wrapper: rig.wrapper });
    rig.control.failing = true;
    await writeWhileFailing(result.current.mutateAsync, { symbolFirst: false });
    await writeWhileFailing(result.current.mutateAsync, { shortNumbers: 'compact' });

    rig.control.failing = false;
    expect(await rig.database.tracker.flush()).toBe(true);

    const settings = await getFormattingSettings(rig.database.client);
    expect(settings.symbolFirst).toBe(false);
    expect(settings.shortNumbers).toBe('compact');
  });

  it('keeps a pending first-run confirm when the Main Currency is set before it saves', async () => {
    const rig = await openRig();
    const { result } = renderHook(
      () => ({ confirm: useConfirmMainCurrency(), set: useSetMainCurrency() }),
      {
        wrapper: rig.wrapper,
      },
    );
    rig.control.failing = true;
    await writeWhileFailing(result.current.confirm.mutateAsync, 'USD' as CurrencyCode);
    await writeWhileFailing(result.current.set.mutateAsync, 'EUR' as CurrencyCode);

    rig.control.failing = false;
    expect(await rig.database.tracker.flush()).toBe(true);

    expect(await getMainCurrency(rig.database.client)).toBe('EUR');
    expect((await listAccounts(rig.database.client)).some((a) => a.isDefault)).toBe(true);
  });
});
