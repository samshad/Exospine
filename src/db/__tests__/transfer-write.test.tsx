import { seedSaved } from '@/test/seed-saved';
import {
  newStandardEntry,
  newTransfer,
  parseAccountId,
  parseCategoryId,
  parseEntryId,
  minorUnits,
  standardToTransfer,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import type { EntryEditFields } from '../repositories/entry-columns';
import { useSaveEntry } from '../hooks/use-entries';
import { useSaveTransfer } from '../hooks/use-transfer-writes';
import { getEntry, getTransferHalves } from '../repositories/entries-repository';
import {
  createTransferStatements,
  updateTransferStatements,
} from '../repositories/transfer-statements';
import { saveKeys } from '../save/save-keys';
import { type Database, startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';

async function openDatabase(): Promise<Database> {
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: createMemoryClient,
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  return result.database;
}

const must = <T,>(r: { ok: true; value: T } | { ok: false; error: unknown }): T => {
  if (!r.ok) throw new Error('fixture');
  return r.value;
};
const account = (id: string) => ({
  id: must(parseAccountId(id)),
  name: id,
  type: 'checking' as const,
  last4: null,
  currency: 'USD' as never,
  defaultBookId: null,
  colour: null,
  sortOrder: 1,
  isDefault: false,
  isClosed: false,
});
const halves = () =>
  must(
    newTransfer({
      id: must(parseEntryId('out-1')),
      pairId: must(parseEntryId('in-1')),
      group: 'g-1',
      from: account('a'),
      to: account('b'),
      amount: { amount: must(minorUnits(4200)), currency: 'USD' as never },
      occurredOn: '2026-12-12' as never,
      timeOfDay: null,
      title: 'Top up',
      note: '',
      books: [],
      viewedBook: undefined,
      now: utcMillis(5_000),
    }),
  );

describe('createTransferStatements', () => {
  it('is one insert per half, From first', () => {
    const statements = createTransferStatements(halves());
    expect(statements).toHaveLength(2);
    expect(statements[0]?.params).toContain('out-1');
    expect(statements[1]?.params).toContain('in-1');
  });
});

const TRANSFER_FIELDS: EntryEditFields = [
  'accountId',
  'categoryId',
  'subcategoryId',
  'kind',
  'direction',
  'amount',
  'currency',
  'occurredOn',
  'timeOfDay',
  'title',
  'bookId',
  'transferGroup',
  'note',
];

describe('useSaveTransfer', () => {
  it('writes both halves together under the transfer key', async () => {
    const database = await openDatabase();
    const wrapper = wrapperFor(database);
    const { result } = renderHook(() => useSaveTransfer(), { wrapper });
    const pair = halves();
    await act(() => result.current.mutateAsync({ kind: 'create', next: [], halves: pair }));
    expect(await getEntry(database.client, pair[0].id)).toEqual(pair[0]);
    expect(await getEntry(database.client, pair[1].id)).toEqual(pair[1]);
    expect(saveKeys.transfer('g-1')).toBe('transfer:g-1');
  });

  it('writes the next occurrence halves in the same batch, and none when it fails', async () => {
    const database = await openDatabase();
    const { result } = renderHook(() => useSaveTransfer(), { wrapper: wrapperFor(database) });
    const [out, into] = halves();
    const next = [
      { ...out, id: must(parseEntryId('n-out')), transferGroup: 'g-2' },
      { ...into, id: must(parseEntryId('n-in')), transferGroup: 'g-2' },
    ];
    await act(() => result.current.mutateAsync({ kind: 'create', next, halves: [out, into] }));
    expect(await getEntry(database.client, must(parseEntryId('n-in')))).not.toBeNull();
    const other = halves();
    // Storage refuses the last half, so the whole batch fails.
    await act(() =>
      result.current
        .mutateAsync({
          kind: 'create',
          next: [
            { ...other[0], id: must(parseEntryId('n-late')), transferGroup: 'g-4' },
            {
              ...other[1],
              id: must(parseEntryId('n-bad')),
              transferGroup: 'g-4',
              title: null as never,
            },
          ],
          halves: [
            { ...other[0], id: must(parseEntryId('x-1')), transferGroup: 'g-3' },
            { ...other[1], id: must(parseEntryId('x-2')), transferGroup: 'g-3' },
          ],
        })
        .catch(() => undefined),
    );
    expect(await getEntry(database.client, must(parseEntryId('x-1')))).toBeNull();
    expect(await getEntry(database.client, must(parseEntryId('n-late')))).toBeNull();
  });

  it('writes neither half when the batch fails', async () => {
    const database = await openDatabase();
    const wrapper = wrapperFor(database);
    const { result } = renderHook(() => useSaveTransfer(), { wrapper });
    const [out, into] = halves();
    // Storage refuses the second half, so the first must roll back.
    await act(() =>
      result.current
        .mutateAsync({ kind: 'create', next: [], halves: [out, { ...into, title: null as never }] })
        .catch(() => undefined),
    );
    expect(await getEntry(database.client, out.id)).toBeNull();
  });
});

describe('editing a Transfer', () => {
  it('reads the halves of a group, From first', async () => {
    const database = await openDatabase();
    const [out, into] = halves();
    const { result } = renderHook(() => useSaveTransfer(), { wrapper: wrapperFor(database) });
    await act(() => result.current.mutateAsync({ kind: 'create', next: [], halves: [out, into] }));
    const read = await getTransferHalves(database.client, 'g-1');
    expect(read.map((e) => e.id)).toEqual([out.id, into.id]);
    expect(await getTransferHalves(database.client, 'nope')).toEqual([]);
  });

  it('updates both halves in one batch under the transfer key', async () => {
    const database = await openDatabase();
    const pair = halves();
    const { result } = renderHook(() => useSaveTransfer(), { wrapper: wrapperFor(database) });
    await act(() => result.current.mutateAsync({ kind: 'create', next: [], halves: pair }));
    const edited = [
      { ...pair[0], amount: 900, title: 'New', updatedAt: utcMillis(8_000) },
      { ...pair[1], amount: 900, title: 'New', updatedAt: utcMillis(8_000) },
    ] as unknown as readonly [(typeof pair)[0], (typeof pair)[1]];
    await act(() =>
      result.current.mutateAsync({
        kind: 'edit',
        next: [],
        halves: edited,
        fields: TRANSFER_FIELDS,
      }),
    );
    expect(await getEntry(database.client, pair[0].id)).toMatchObject({
      amount: 900,
      title: 'New',
    });
    expect(await getEntry(database.client, pair[1].id)).toMatchObject({
      amount: 900,
      title: 'New',
    });
    expect(updateTransferStatements(edited, TRANSFER_FIELDS)).toHaveLength(2);
  });
});

const CONVERT_FIELDS: EntryEditFields = [
  ...TRANSFER_FIELDS,
  'equivalentAmount',
  'equivalentCurrency',
];

describe('a Transfer edit field list', () => {
  it('a Transfer edit writes the listed fields on both halves and nothing else', async () => {
    const database = await openDatabase();
    const pair = halves();
    const { result } = renderHook(() => useSaveTransfer(), { wrapper: wrapperFor(database) });
    await act(() => result.current.mutateAsync({ kind: 'create', next: [], halves: pair }));
    await seedSaved(
      database.tracker.write(saveKeys.backupRestore, [
        {
          sql: `UPDATE entries SET note = 'background', equivalent_amount = 5 WHERE transfer_group = ?`,
          params: ['g-1'],
        },
      ]),
    );
    const edited = pair.map((half) => ({
      ...half,
      title: 'Renamed',
      note: 'form note',
      equivalentAmount: null,
      updatedAt: utcMillis(8_000),
    })) as unknown as readonly [(typeof pair)[0], (typeof pair)[1]];
    await act(() =>
      result.current.mutateAsync({ kind: 'edit', next: [], halves: edited, fields: ['title'] }),
    );
    for (const half of pair) {
      expect(await getEntry(database.client, half.id)).toMatchObject({
        title: 'Renamed',
        note: 'background',
        equivalentAmount: 5,
      });
    }
  });
});

describe('converting a Standard Entry', () => {
  const setup = async () => {
    const database = await openDatabase();
    const wrapper = wrapperFor(database);
    const plain = newStandardEntry({
      id: must(parseEntryId('out-1')),
      account: account('a'),
      categoryId: must(parseCategoryId('food')),
      direction: 'outflow',
      amount: must(minorUnits(4200)),
      occurredOn: '2026-12-12' as never,
      title: 'Visa',
      note: '',
      bookId: 'home' as never,
      now: utcMillis(1_000),
    });
    // A taxed Entry: converting must leave no tax on the Transfer half.
    const entry = {
      ...plain,
      taxRateId: 'gst',
      taxLabel: 'GST',
      taxRate: 5000 as never,
      taxAmount: must(minorUnits(200)),
      taxIsManual: true,
      equivalentAmount: must(minorUnits(3100)),
      equivalentCurrency: 'EUR' as never,
    };
    const { result } = renderHook(() => ({ transfer: useSaveTransfer(), entry: useSaveEntry() }), {
      wrapper,
    });
    await act(() =>
      result.current.entry.mutateAsync({ next: [], entry, isNew: true, learned: null }),
    );
    const [updated, created] = must(
      standardToTransfer(entry, {
        pairId: must(parseEntryId('in-1')),
        group: 'g-1',
        from: account('a'),
        to: account('b'),
        amount: { amount: entry.amount, currency: 'USD' as never },
        occurredOn: entry.occurredOn,
        timeOfDay: null,
        title: 'Visa',
        note: '',
        books: [],
        viewedBook: undefined,
        now: utcMillis(5_000),
      }),
    );
    return { database, result, updated, created };
  };

  it('updates the Entry and adds the other half in one batch', async () => {
    const { database, result, updated, created } = await setup();
    await act(() =>
      result.current.transfer.mutateAsync({
        kind: 'convert',
        next: [],
        updated,
        created,
        fields: CONVERT_FIELDS,
      }),
    );
    expect(await getEntry(database.client, updated.id)).toEqual(updated);
    expect(await getEntry(database.client, created.id)).toEqual(created);
    expect(updated.categoryId).toBeNull();
    expect(updated.taxAmount).toBeNull();
    expect(updated.equivalentAmount).toBeNull();
    expect(await getEntry(database.client, updated.id)).toMatchObject({
      equivalentAmount: null,
      equivalentCurrency: null,
    });
  });

  it('changes nothing when the new half cannot be written', async () => {
    const { database, result, updated, created } = await setup();
    await act(() =>
      result.current.transfer
        .mutateAsync({
          kind: 'convert',
          next: [],
          updated,
          created: { ...created, id: updated.id },
          fields: CONVERT_FIELDS,
        })
        .catch(() => undefined),
    );
    expect(await getEntry(database.client, updated.id)).toMatchObject({
      kind: 'standard',
      categoryId: 'food',
      taxLabel: 'GST',
    });
  });
});
