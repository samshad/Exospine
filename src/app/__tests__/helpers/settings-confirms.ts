import { buildBackupSnapshot } from '@/db';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { controlledStart } from './controlled-start';
import { memoryStart, ONBOARDED, renderApp } from './render-app';

const inDialog = (box: HTMLElement, name: string) => within(box).getByRole('button', { name });

/** Data & Backup with the Restore Backup dialog filled in; `save` is its Restore button. */
export async function askRestore() {
  const { start, stop, control } = controlledStart(ONBOARDED);
  renderApp({ path: '/settings/data-backup', start });
  const user = userEvent.setup();
  const source = await memoryStart(ONBOARDED)();
  if (source.kind !== 'ready') throw new Error('no database for the Backup');
  const json = JSON.stringify(await buildBackupSnapshot(source.database.client));
  const input = await screen.findByLabelText<HTMLInputElement>('Restore backup file');
  await user.upload(input, new File([json], 'b.json', { type: 'application/json' }));
  const box = await screen.findByRole('dialog');
  await user.type(within(box).getByLabelText(/Type RESTORE/i), 'RESTORE');
  return { stop, control, input, save: inDialog(box, 'Restore') };
}

/** Settings with the Clear This Device dialog filled in; `save` is its Clear This Device button. */
export async function askClear() {
  const { start, control } = controlledStart(ONBOARDED);
  renderApp({ path: '/settings', start });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Clear This Device' }));
  const box = await screen.findByRole('dialog');
  await user.type(within(box).getByLabelText('Type CLEAR to confirm'), 'CLEAR');
  return { control, save: inDialog(box, 'Clear This Device') };
}
