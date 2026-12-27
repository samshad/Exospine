/** Where the focus goes while a form that waits for its save is locked (#700). */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { REOPENED } from './helpers/reopened-forms';
import { startClock } from './helpers/schedule-app';

type App = Awaited<ReturnType<typeof openKeptApp>>;
let opened: App | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

describe.each(REOPENED)('$form, the focus while a save waits', (at) => {
  const inside = () => within(screen.getByRole('dialog', { name: at.form }));
  const button = (name: string) => inside().getByRole('button', { name });
  const field = () => inside().getByLabelText<HTMLInputElement>(at.field);
  /** The line that says why the form is locked. */
  const line = () => inside().getByRole('status');

  const open = async () => {
    const app = await openKeptApp('/accounts', at.seed);
    opened = app;
    await screen.findByRole('navigation', { name: 'Workspaces' });
    await app.go(at.path);
    await screen.findByRole('dialog', { name: at.form });
    await inside().findByLabelText(at.field);
    return app;
  };
  /** "Trip" renamed to "Travel" and saved with Enter while storage refuses. */
  const saveByKeyboard = async () => {
    const app = await open();
    await app.user.clear(field());
    await app.user.type(field(), 'Travel');
    app.refuse();
    await app.user.keyboard('{Enter}');
    await app.settle();
    return app;
  };
  /** Left while it waits, and opened again: the form is locked from the start. */
  const openedLocked = async () => {
    const app = await saveByKeyboard();
    await app.user.click(button('Cancel'));
    await app.settle();
    await app.go(at.path);
    await screen.findByRole('dialog', { name: at.form });
    await inside().findByLabelText(at.field);
    await app.settle();
    return app;
  };
  const refuseForGood = async (app: App) => {
    await app.meanwhile([
      {
        sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
          VALUES ('gone', 'accounts', 'no-more', 1, 1, 1)`,
      },
    ]);
    app.changeWithin({
      sql: `INSERT INTO entries (id, account_id, direction, amount, currency, occurred_on,
          created_at, updated_at)
        VALUES ('bad', 'no-more', 'expense', 1, 'CAD', '2026-01-01', 1, 1)`,
    });
  };

  it('is on the line that says why once the form locks, and goes back after a late refusal', async () => {
    const app = await saveByKeyboard();
    expect(field()).toBeDisabled();
    expect(line()).toHaveFocus();

    await refuseForGood(app);
    await app.retry();
    await waitFor(() => {
      expect(field()).toBeEnabled();
    });
    expect(field()).toHaveFocus();
  });

  // The fields are off, so the dialog's own first focus is Cancel: not lost, and left there.
  it('is on Cancel in a form opened locked, and Escape closes it', async () => {
    const app = await openedLocked();
    expect(button('Cancel')).toHaveFocus();
    await app.user.keyboard('{Escape}');
    await app.settle();
    expect(screen.queryByRole('dialog', { name: at.form })).toBeNull();
  });

  it('stays on Cancel once a form opened locked is on', async () => {
    const app = await openedLocked();
    await app.mend();
    await waitFor(() => {
      expect(field()).toBeEnabled();
    });
    expect(button('Cancel')).toHaveFocus();
  });
});
