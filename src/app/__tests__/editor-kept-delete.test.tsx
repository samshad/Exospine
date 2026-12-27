/** An Account, Budget or Goal whose Delete waits: its form waits too, and closes with it (#700). */
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE, openKeptApp } from './helpers/kept-app';
import { REOPENED } from './helpers/reopened-forms';
import { startClock } from './helpers/schedule-app';

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

describe.each(REOPENED)('$form, opened while the Delete of its row waits', (at) => {
  const inside = () => within(screen.getByRole('dialog', { name: at.form }));

  it('is locked, then closes, and never says "Saved." for a row that is gone', async () => {
    const app = await openKeptApp('/accounts', at.seed);
    opened = app;
    await screen.findByRole('navigation', { name: 'Workspaces' });
    const isAccount = at.form === 'Edit account';
    await app.go(isAccount ? '/accounts/trip' : at.path);
    const remove = await screen.findByRole('button', { name: 'Delete' });
    app.refuse();
    await app.user.click(remove);
    await app.settle();
    expect(app.unsaved()).toBe(1);

    // A Budget and a Goal are deleted in their form, which stays open: left, then opened again.
    if (!isAccount) {
      await app.user.click(inside().getByRole('button', { name: 'Cancel' }));
      await app.settle();
    }
    await app.go(at.path);
    await screen.findByRole('dialog', { name: at.form });
    expect(await inside().findByLabelText(at.field)).toBeDisabled();
    expect(inside().getByText(KEPT_LINE)).toBeVisible();
    expect(inside().getByRole('button', { name: 'Cancel' })).toBeEnabled();

    await app.mend();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: at.form })).toBeNull();
    });
    expect(await app.query(at.row)).toEqual([]);
    expect(app.unsaved()).toBe(0);
    expect(screen.queryByText(SAVED_TEXT)).toBeNull();
  });
});
