/** Delete from the Manage list while an edit of that Budget still waits to be saved (#700). */
import { SAVED_TEXT } from '@/shared/lib/common-texts';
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

const at = REOPENED[1];

/** The form saved with `change` while storage refuses, then closed. */
async function keptEdit(change: (app: NonNullable<typeof opened>) => Promise<unknown>) {
  const app = await openKeptApp('/accounts', at.seed);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await app.go(at.path);
  const dialog = within(await screen.findByRole('dialog', { name: at.form }));
  const name = await dialog.findByLabelText(at.field);
  await app.user.clear(name);
  await app.user.type(name, 'Travel');
  await change(app);
  app.refuse();
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
  await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
  await app.settle();
  return app;
}

async function pressDelete(app: NonNullable<typeof opened>) {
  await app.go('/plan/budgets');
  const row = (await screen.findByRole('link', { name: 'Trip' })).closest('li');
  if (row === null) throw new Error('No row for Trip');
  await app.user.click(within(row).getByRole('button', { name: 'Delete budget' }));
  await app.settle();
}

const binned = async (app: NonNullable<typeof opened>) =>
  JSON.stringify(await app.query('SELECT rows_json FROM recently_deleted'));

describe('a waiting Budget edit, then Delete from the Manage list', () => {
  it('never puts the old name in the bin beside "Saved."', async () => {
    const app = await keptEdit(() => Promise.resolve());
    await pressDelete(app);
    await app.mend();

    expect(await screen.findByText(SAVED_TEXT)).toBeVisible();
    expect(await binned(app)).toContain('Travel');
    expect(await binned(app)).not.toContain('Trip');
    expect(await app.query(at.row)).toEqual([]);
    expect(app.unsaved()).toBe(0);
  });

  it('bins the stored Budget when the waiting save is refused in the end', async () => {
    const app = await keptEdit(async (running) => {
      const dialog = within(screen.getByRole('dialog', { name: at.form }));
      await running.user.click(dialog.getByRole('radio', { name: 'Only selected' }));
      await running.user.click(await dialog.findByRole('checkbox', { name: 'Health' }));
    });
    await app.meanwhile([{ sql: "DELETE FROM categories WHERE name = 'Health'" }]);
    await pressDelete(app);
    await app.mend();

    expect(app.unsaved()).toBe(0);
    expect(await app.query(at.row)).toEqual([]);
    expect(await binned(app)).toContain('Trip');
    expect(await binned(app)).not.toContain('Travel');
  });
});
