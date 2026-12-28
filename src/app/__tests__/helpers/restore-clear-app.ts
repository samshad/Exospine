import { buildBackupSnapshot, type Database, type Statement } from '@/db';
import { createMemoryClient, entrySeed, testEntry } from '@/db/testing';
import type { EntryId, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { memoryStart, ONBOARDED } from './render-app';

/** The app over a database whose writes the test can turn down or hold, by their statements. */
export function faultyApp() {
  const control: { on: (statements: readonly Statement[]) => void | Promise<void> } = {
    on: () => undefined,
  };
  let database: Database | null = null;
  const boot = memoryStart(ONBOARDED, undefined, async () => {
    const real = await createMemoryClient();
    return {
      ...real,
      transaction: async (statements, options) => {
        await control.on(statements);
        return real.transaction(statements, options);
      },
    };
  });
  const start = async () => {
    const result = await boot();
    if (result.kind === 'ready') database = result.database;
    return result;
  };
  const db = () => {
    if (database === null) throw new Error('not started');
    return database;
  };
  return { control, start, db };
}

export const names = (statements: readonly Statement[], word: string) =>
  statements.some((s) => s.sql.includes(word) || s.params?.includes(word) === true);
/** A Restore empties the tables but only Clear This Device empties every preference. */
export const isRestore = (statements: readonly Statement[]) =>
  names(statements, 'DELETE FROM books') &&
  !statements.some((s) => s.sql === 'DELETE FROM device_preferences');
export const isClear = (statements: readonly Statement[]) => names(statements, 'DELETE FROM books');
export const refuse = () => {
  throw new Error('disk full');
};

/** One Entry to write. */
export const WAITING = entrySeed([
  testEntry({ id: 'entry-waiting' as EntryId, title: 'Waiting Lunch', amount: 100 as MinorUnits }),
]);

/** Every Safety Backup the app downloads, as text. */
export function recordDownloads(): Blob[] {
  const blobs: Blob[] = [];
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    blobs.push(blob as Blob);
    return 'blob:mock-url';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  return blobs;
}

export type User = ReturnType<typeof userEvent.setup>;

export async function chooseBackup(user: User): Promise<HTMLElement> {
  const source = await memoryStart(ONBOARDED)();
  if (source.kind !== 'ready') throw new Error('no fixture');
  const json = JSON.stringify(await buildBackupSnapshot(source.database.client));
  await user.upload(
    await screen.findByLabelText<HTMLInputElement>('Restore backup file'),
    new File([json], 'b.json', { type: 'application/json' }),
  );
  return screen.findByRole('dialog');
}

export async function typeAndRestore(user: User, dialog: HTMLElement) {
  await user.type(within(dialog).getByLabelText(/Type RESTORE/i), 'RESTORE');
  await user.click(within(dialog).getByRole('button', { name: 'Restore' }));
}

export async function confirmClear(user: User) {
  await user.click(await screen.findByRole('button', { name: 'Clear This Device' }));
  await user.type(await screen.findByLabelText('Type CLEAR to confirm'), 'CLEAR');
  await user.click(screen.getByRole('button', { name: 'Clear This Device' }));
}
