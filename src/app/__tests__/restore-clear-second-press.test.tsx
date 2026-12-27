import { saveKeys } from '@/db';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderApp } from './helpers/render-app';
import {
  chooseBackup,
  faultyApp,
  isRestore,
  recordDownloads,
  WAITING,
} from './helpers/restore-clear-app';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Two quick presses on Restore (#688)', () => {
  it('make one Safety Backup and one Restore, and say nothing failed', async () => {
    const user = userEvent.setup();
    const downloads = recordDownloads();
    const app = faultyApp();
    renderApp({ path: '/settings/data-backup', start: app.start });
    const dialog = await chooseBackup(user);
    await app.db().tracker.write(saveKeys.preference('waiting'), WAITING);
    let restores = 0;
    app.control.on = (s) => {
      if (isRestore(s)) restores += 1;
    };
    await user.type(within(dialog).getByLabelText(/Type RESTORE/i), 'RESTORE');

    const button = within(dialog).getByRole('button', { name: 'Restore' });
    act(() => {
      button.click();
      button.click();
    });

    expect((await screen.findAllByText('Backup restored')).length).toBeGreaterThan(0);
    await app.db().tracker.flush();
    expect(downloads).toHaveLength(1);
    expect(restores).toBe(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/Couldn't restore backup/)).not.toBeInTheDocument();
  });
});
