/** Where the focus goes while the Delete in a form waits for its save (#700). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { REOPENED } from './helpers/reopened-forms';
import { startClock } from './helpers/schedule-app';

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

/** The Account form has no Delete. */
const DELETABLE = REOPENED.filter(({ form }) => form !== 'Edit account');

describe.each(DELETABLE)('$form, the focus while its Delete waits', (at) => {
  const inside = () => within(screen.getByRole('dialog', { name: at.form }));

  it('is on the line that says why, and Enter writes nothing more', async () => {
    const app = await openKeptApp('/accounts', at.seed);
    opened = app;
    await screen.findByRole('navigation', { name: 'Workspaces' });
    await app.go(at.path);
    await screen.findByRole('dialog', { name: at.form });
    await inside().findByLabelText(at.field);

    app.refuse();
    inside().getByRole('button', { name: 'Delete' }).focus();
    await app.user.keyboard('{Enter}');
    await app.settle();

    expect(inside().getByRole('status')).toHaveFocus();
    await app.user.keyboard('{Enter}');
    await app.settle();
    expect(app.unsaved()).toBe(1);
  });
});
