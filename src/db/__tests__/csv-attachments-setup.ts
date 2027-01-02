/** A real database with receipts on its Entries, its CSV exported, edited and imported by the hooks. */
import {
  applyImportEdits,
  type BookScope,
  buildImportPlan,
  type CurrencyCode,
  type EntryFilter,
  type EntryId,
  type ImportPlan,
  parseCsvText,
  utcMillis,
} from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

import type { Statement } from '../client/db-client';
import { useCsvExport } from '../hooks/use-csv-export';
import { useCsvImport, useImportContext } from '../hooks/use-csv-import';
import { useDeleteEntry, useDeleteTransfer } from '../hooks/use-delete-writes';
import { listAttachments } from '../repositories/attachments-repository';
import { getEntry } from '../repositories/entries-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';
import { CHEQUING, SAVINGS } from './csv-import-setup';
import { storedAttachment } from './helpers/attachments';

export const ACCOUNTS: readonly Statement[] = [
  accountStatement(testAccount({ id: CHEQUING, name: 'Chequing' })),
  accountStatement(testAccount({ id: SAVINGS, name: 'Savings' })),
];

/** The `n`th receipt of an Entry, `n` from 1: a higher `n` is newer, and its row id sorts earlier. */
export const receipt = (entryId: string, n: number, fileName = `${entryId}-${String(n)}.pdf`) =>
  storedAttachment({
    id: `${entryId}-${String(1000 - n)}`,
    entryId: entryId as EntryId,
    driveFileId: `drive-${entryId}-file-${String(n)}`,
    fileName,
    mediaType: 'application/pdf',
    size: 100 + n,
    createdAt: utcMillis(1000 + n),
  });

/** The item of `receipt(entryId, n)` as the CSV cell holds it. */
export const item = (entryId: string, n: number, name = `${entryId}-${String(n)}.pdf`) => ({
  id: `drive-${entryId}-file-${String(n)}`,
  name,
  type: 'application/pdf',
  size: 100 + n,
});

export const cellOf = (...items: ReturnType<typeof item>[]) => JSON.stringify(items);

const csvLine = (cells: readonly string[]) =>
  cells.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',');

/** Every row of a CSV text, by the names in its header. */
export function rowsOf(csv: string): Record<string, string>[] {
  const table = parseCsvText(csv);
  if (!table.ok) throw new Error(table.error);
  const { headers, rows } = table.value;
  return rows.map((row) =>
    Object.fromEntries(headers.map((name, i): [string, string] => [name, row.cells[i] ?? ''])),
  );
}

export const cellsById = (csv: string) =>
  Object.fromEntries(
    rowsOf(csv).map((row): [string, string] => [row.id ?? '', row.attachments ?? '']),
  );

/** The same file, with some cells of the row `id` written otherwise. */
export function edited(csv: string, id: string, over: Record<string, string>): string {
  const rows = rowsOf(csv).map((row) => (row.id === id ? { ...row, ...over } : row));
  const names = Object.keys(rows[0] ?? {});
  return [names, ...rows.map((row) => names.map((name) => row[name] ?? ''))]
    .map(csvLine)
    .join('\n');
}

/** A hand-written file: one expense of 5.00 for each row. */
export const fileOf = (...rows: readonly { id: string; account: string; cell: string }[]) =>
  [
    'id,account,amount,currency,date,kind,direction,status,attachments',
    ...rows.map(({ id, account, cell }) =>
      csvLine([id, account, '-5.00', 'CAD', '2026-01-03', 'standard', 'outflow', 'posted', cell]),
    ),
  ].join('\n');

export async function openCsvApp(seed: readonly Statement[] = []) {
  const client = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(client));
  if (seed.length > 0) await writeBin(database, [...seed]);
  const { result } = renderHook(
    () => ({
      ctx: useImportContext(),
      csvImport: useCsvImport(),
      csvExport: useCsvExport(),
      deleteEntry: useDeleteEntry(),
      deleteTransfer: useDeleteTransfer(),
    }),
    { wrapper: wrapperFor(database) },
  );
  await waitFor(() => {
    expect(result.current.ctx.data).toBeDefined();
  });

  return {
    client,
    database,
    hooks: result,
    planOf: (csv: string): ImportPlan => {
      const table = parseCsvText(csv);
      const context = result.current.ctx.data;
      if (!table.ok || context === undefined) throw new Error('nothing to plan');
      return buildImportPlan({
        ...context,
        mainCurrency: 'CAD' as CurrencyCode,
        table: table.value,
        format: 'v1',
        now: utcMillis(9000),
        generateId: () => crypto.randomUUID(),
      });
    },
    save: async (plan: ImportPlan) => {
      await act(() => result.current.csvImport.mutateAsync(plan));
    },
    exportAll: async () => (await result.current.csvExport.exportAll()).csv,
    exportFiltered: async (filter: EntryFilter, scope: BookScope) =>
      (await result.current.csvExport.exportFiltered(filter, scope)).csv,
    entry: async (id: string) => {
      const entry = await getEntry(client, id as EntryId);
      if (entry === null) throw new Error(`${id} is not stored`);
      return entry;
    },
    /** What the Entry shows of its own receipts, oldest first, in the words of the CSV cell. */
    shows: async (id: string) =>
      (await listAttachments(client, { entryId: id as EntryId, transferGroup: null })).map((a) => ({
        id: a.driveFileId,
        name: a.fileName,
        type: a.mediaType,
        size: a.size,
      })),
    /** Waits until the import knows that these Entries are gone. */
    forgets: (...ids: string[]) =>
      waitFor(() => {
        for (const id of ids) {
          expect(result.current.ctx.data?.existingEntryIds.has(id)).toBe(false);
        }
      }),
  };
}

export const skipDuplicates = (plan: ImportPlan) =>
  applyImportEdits(plan, {
    duplicateChoices: Object.fromEntries(plan.possibleDuplicates.map((d) => [d.key, 'skip'])),
  });
