import { buildBackupSnapshot } from '@/db/snapshot/export-snapshot';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  LIST_READ,
  listReads,
  newForm,
  ptsIsMain,
  save500,
  watched,
} from './helpers/custom-currency';
import { memoryStart, renderApp } from './helpers/render-app';

const FAILURE = { name: "Exospine can't open its storage" };

/** Restores a Backup whose PTS has three decimals over data whose PTS has none. */
async function restoreOtherPts(app: ReturnType<typeof watched>, beforeConfirm: () => void) {
  const user = userEvent.setup();
  const other = await memoryStart(ptsIsMain(3))();
  if (other.kind !== 'ready') throw new Error('not started');
  const json = JSON.stringify(await buildBackupSnapshot(other.database.client));
  const view = renderApp({ path: '/settings/data-backup', start: app.start });
  await user.upload(
    await screen.findByLabelText<HTMLInputElement>('Restore backup file'),
    new File([json], 'other.json', { type: 'application/json' }),
  );
  const dialog = await screen.findByRole('dialog');
  await user.type(within(dialog).getByLabelText(/Type RESTORE/i), 'RESTORE');
  beforeConfirm();
  await user.click(within(dialog).getByRole('button', { name: 'Restore' }));
  return view;
}

async function clearDevice(app: ReturnType<typeof watched>, beforeConfirm: () => void) {
  const user = userEvent.setup();
  renderApp({ path: '/settings', start: app.start });
  await user.click(await screen.findByRole('button', { name: 'Clear This Device' }));
  await user.type(await screen.findByLabelText('Type CLEAR to confirm'), 'CLEAR');
  beforeConfirm();
  await user.click(screen.getByRole('button', { name: 'Clear This Device' }));
}

describe('the list of Custom Currencies after the data is replaced (#691)', () => {
  it('is the list of the restored data', async () => {
    const app = watched(ptsIsMain());
    const { router } = await restoreOtherPts(app, () => undefined);

    expect((await screen.findAllByText('Backup restored')).length).toBeGreaterThanOrEqual(1);
    await act(() => router.navigate('/plan/budgets/new'));
    expect(await save500(app, 'budgets')).toEqual([500_000]);
  });

  it('shows the Storage Failure page, not the old list, when the read after a Restore fails', async () => {
    const app = watched(ptsIsMain());
    const { router } = await restoreOtherPts(app, () => {
      app.control.failReads = LIST_READ;
    });

    expect(await screen.findByRole('heading', FAILURE)).toBeInTheDocument();
    await act(() => router.navigate('/plan/budgets/new'));
    expect(newForm('budgets')).not.toBeInTheDocument();
  });

  it('is read again after Clear this device, and the app opens', async () => {
    const app = watched(ptsIsMain());
    const after: ReturnType<typeof listReads>[] = [];
    await clearDevice(app, () => {
      const reads = listReads();
      after.push(reads);
      // Passes every read on at once: only there to see that the list is read again.
      app.control.holdReads = { match: reads.match, until: Promise.resolve() };
    });

    expect(
      await screen.findByRole('heading', { name: /Welcome to Exospine/i }),
    ).toBeInTheDocument();
    await after[0]?.wasTried();
  });

  it('shows the Storage Failure page when the read after Clear this device fails', async () => {
    const app = watched(ptsIsMain());
    await clearDevice(app, () => {
      app.control.failReads = LIST_READ;
    });

    expect(await screen.findByRole('heading', FAILURE)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Welcome to Exospine/i })).not.toBeInTheDocument();
  });
});
