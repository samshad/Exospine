/** A new Account, Budget or Goal whose save waits, lands, and whose row is then opened (#700). */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE, openKeptApp } from './helpers/kept-app';
import { NEW_FORMS } from './helpers/reopened-forms';
import { startClock } from './helpers/schedule-app';

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

describe.each(NEW_FORMS)('$form, saved while storage refuses', (at) => {
  const inside = (name: string) => within(screen.getByRole('dialog', { name }));

  it('opens the stored row on once it has landed', async () => {
    const app = await openKeptApp('/accounts', []);
    opened = app;
    await screen.findByRole('navigation', { name: 'Workspaces' });
    await app.go(at.path);
    await screen.findByRole('dialog', { name: at.form });
    await app.user.type(await inside(at.form).findByLabelText(at.field), 'Travel');
    if (at.amount !== null) await app.user.type(inside(at.form).getByLabelText(at.amount), '50');
    app.refuse();
    await app.user.click(inside(at.form).getByRole('button', { name: 'Save' }));
    await app.settle();
    await app.user.click(inside(at.form).getByRole('button', { name: 'Cancel' }));
    await app.settle();
    await app.mend();

    const [stored] = await app.query<{ id: string }>(at.id);
    await app.go(at.editPath(stored?.id ?? 'none'));
    await screen.findByRole('dialog', { name: at.edit });
    const field = await inside(at.edit).findByLabelText(at.field);
    await waitFor(() => {
      expect(field).toBeEnabled();
    });
    expect(field).toHaveValue('Travel');
    expect(inside(at.edit).getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(inside(at.edit).queryByText(KEPT_LINE)).toBeNull();
  });
});
