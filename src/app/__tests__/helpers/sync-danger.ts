/** The Restore, Erase All Data and Clear This Device boxes, on two Devices of one fake Drive. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'vitest';

import { dataOf, entryStatement } from '../../../db/__tests__/helpers/sync-data';
import { type Device, tick, type World } from '../../../db/__tests__/helpers/sync-devices';
import { backupOf, safetyFiles } from '../../../db/__tests__/helpers/sync-scenarios';
import { openApp, type OpenOptions, pageDrawn, SLOW } from './sync-screen';

export type User = ReturnType<typeof userEvent.setup>;

export const SETTINGS = '/settings';
export const ERASE = 'Erase All Data';
export const CLEAR = 'Clear This Device';

export const driveNow = (world: World) =>
  Object.fromEntries(world.drive.files().map((file) => [file.name, file.text]));

/** Id to amount of each Safety Backup of reason `restore` in Drive. */
export const restoreCopies = (world: World) =>
  safetyFiles(world.drive)
    .filter((file) => file.properties.reason === 'restore')
    .map((file) =>
      Object.fromEntries(dataOf(file.text).entries.map((row) => [row.id, row.amount])),
    );

/** `a` and `b` in step with `rent` of 12.00. */
export async function twoInStep(world: World) {
  const a = await world.device({ seed: [entryStatement('rent')] });
  const b = await world.device();
  return { a, b };
}

/** The app of `b` at `path`, drawn. */
export async function show(b: Device, path: string, options?: OpenOptions) {
  const app = await openApp(b, path, options);
  await pageDrawn();
  return { app, user: userEvent.setup() };
}

/** Presses the row's button once it can be pressed, and gives the box. */
async function openFrom(user: User, name: string) {
  const button = await screen.findByRole('button', { name }, SLOW);
  await waitFor(() => {
    expect(button).toBeEnabled();
  }, SLOW);
  await user.click(button);
  return screen.findByRole('dialog', {}, SLOW);
}

export async function openErase(user: User) {
  const dialog = await openFrom(user, ERASE);
  const field = within(dialog).getByLabelText('Type ERASE to confirm');
  const confirm = within(dialog).getByRole('button', { name: ERASE });
  return { dialog, field, confirm };
}

export async function openClear(user: User) {
  const dialog = await openFrom(user, CLEAR);
  const field = within(dialog).getByLabelText('Type CLEAR to confirm');
  const confirm = within(dialog).getByRole('button', { name: CLEAR });
  return { dialog, field, confirm };
}

/** Chooses a Backup of this Device's data as it is now, on Data & Backup. */
export async function openRestore(
  user: User,
  b: Device,
  backup?: Awaited<ReturnType<typeof backupOf>>,
) {
  const json = JSON.stringify(backup ?? (await backupOf(b)));
  const input = await screen.findByLabelText<HTMLInputElement>('Restore backup file', {}, SLOW);
  await waitFor(() => {
    expect(input).toBeEnabled();
  }, SLOW);
  await user.upload(input, new File([json], 'b.json', { type: 'application/json' }));
  const dialog = await screen.findByRole('dialog', {}, SLOW);
  const field = within(dialog).getByLabelText(/Type RESTORE/);
  const confirm = within(dialog).getByRole('button', { name: 'Restore' });
  return { dialog, field, confirm };
}

export const noBox = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  }, SLOW);

/** An Erase that has begun on `b` and is kept from deleting the other files. */
export async function unfinishedErase(world: World) {
  const { a, b } = await twoInStep(world);
  const release = b.net.hold('remove');
  void b.database.sync.eraseAll();
  await waitFor(async () => {
    await tick();
    expect(b.status().job).toBe('erase');
  }, SLOW);
  return { a, b, release };
}
