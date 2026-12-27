/** An Account, Budget or Goal form opened again while its first save waits (#700). */
import { heldRows } from '@/components/domain/held-rows';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { act, screen, waitFor, within } from '@testing-library/react';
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

/** A write that puts a row on a deleted Account is refused for good, not kept. */
async function refuseForGood(app: Awaited<ReturnType<typeof openKeptApp>>) {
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
}

describe.each(REOPENED)('$form, opened again while its save waits', (at) => {
  const editor = () => screen.queryByRole('dialog', { name: at.form });
  const inside = () => within(screen.getByRole('dialog', { name: at.form }));
  const button = (name: string) => inside().getByRole('button', { name });
  const field = () => inside().getByLabelText<HTMLInputElement>(at.field);
  const second = () => inside().getByLabelText<HTMLInputElement>(at.second);

  /** "Trip" renamed to "Travel", saved while storage refuses, left, and opened again. */
  const reopened = async () => {
    const app = await openKeptApp('/accounts', at.seed);
    opened = app;
    await screen.findByRole('navigation', { name: 'Workspaces' });
    const open = async (path: string = at.path) => {
      await app.go(path);
      await screen.findByRole('dialog', { name: at.form });
      await inside().findByLabelText(at.field);
    };
    await open();
    await app.user.clear(field());
    await app.user.type(field(), 'Travel');
    app.refuse();
    await app.user.click(button('Save'));
    await app.settle();
    await app.user.click(button('Cancel'));
    await app.settle();
    return { ...app, open };
  };
  type App = Awaited<ReturnType<typeof reopened>>;
  const row = (app: App) => app.query(at.row);

  const expectLocked = () => {
    expect(inside().getByText(KEPT_LINE)).toBeVisible();
    expect(field()).toBeDisabled();
    expect(button('Save')).toBeDisabled();
    expect(button('Cancel')).toBeEnabled();
    for (const name of ['Delete', 'Archive']) {
      const writes = inside().queryByRole('button', { name });
      if (writes !== null) expect(writes).toBeDisabled();
    }
  };
  const saveSecond = async (app: App) => {
    await app.user.clear(second());
    await app.user.type(second(), at.typed);
    await app.user.click(button('Save'));
    await app.settle();
  };

  it('is locked, and Save and Enter write nothing', async () => {
    const app = await reopened();
    await app.open();
    expectLocked();
    await app.user.click(button('Save'));
    await app.user.keyboard('{Enter}');
    await app.settle();
    expect(app.unsaved()).toBe(1);
    expect(editor()).not.toBeNull();
    expect(screen.queryByText(SAVED_TEXT)).toBeNull();
    expect(await row(app)).toEqual([at.before]);
  });

  it('shows the new name once it lands, is on, and a second Save stores both', async () => {
    const app = await reopened();
    await app.open();
    await app.mend();
    await waitFor(() => {
      expect(field()).toBeEnabled();
    });
    expect(field()).toHaveValue('Travel');
    expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);

    await saveSecond(app);
    expect(editor()).toBeNull();
    expect(await row(app)).toEqual([at.after]);
    expect(app.unsaved()).toBe(0);
    expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(2);
  });

  it('is on with the stored values when the first save is refused for good', async () => {
    const app = await reopened();
    await app.open();
    await refuseForGood(app);
    await app.retry();
    expect(app.unsaved()).toBe(0);
    await waitFor(() => {
      expect(field()).toBeEnabled();
    });
    expect(field()).toHaveValue('Trip');
    expect(button('Save')).toBeEnabled();
    expect(screen.queryByText(SAVED_TEXT)).toBeNull();
    // Told once, by the page's line for a change refused later (ADR 0048), not by the form.
    expect(screen.getAllByText(/Its account no longer exists\. Please check it/)).toHaveLength(1);
    expect(await row(app)).toEqual([at.before]);
  });

  it('closes on Cancel without a question, and the first change is stored', async () => {
    const app = await reopened();
    await app.open();
    await app.user.click(button('Cancel'));
    await app.settle();
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
    expect(editor()).toBeNull();
    await app.mend();
    expect(await row(app)).toEqual([at.renamed]);
    expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
  });

  it('closes when the row is deleted meanwhile, and nothing is written back', async () => {
    const app = await reopened();
    await app.open();
    await app.meanwhile([{ sql: at.remove }]);
    await app.mend();
    await waitFor(() => {
      expect(editor()).toBeNull();
    });
    expect(await row(app)).toEqual([]);
    expect(app.unsaved()).toBe(0);
  });

  it('holds nothing after a save refused at once', async () => {
    const app = await openKeptApp('/accounts', at.seed);
    opened = app;
    await screen.findByRole('navigation', { name: 'Workspaces' });
    await app.go(at.path);
    await app.user.type(
      await within(await screen.findByRole('dialog')).findByLabelText(at.field),
      '!',
    );
    await refuseForGood(app);
    await app.user.click(button('Save'));
    await app.settle();
    expect(app.unsaved()).toBe(0);
    expect(heldRows.holdsAny(['trip'])).toBe(false);
    expect(field()).toBeEnabled();
    expect(await app.query(at.row)).toEqual([at.before]);
  });

  it('leaves the form of another row on', async () => {
    const app = await reopened();
    await app.open(at.other);
    expect(field()).toBeEnabled();
    expect(button('Save')).toBeEnabled();
    expect(inside().queryByText(KEPT_LINE)).toBeNull();
  });

  it('shows nothing to save when the read after the landing fails, then the new name', async () => {
    const app = await reopened();
    await app.open();
    app.failNext(1000, at.listRead);
    await app.mend();
    // An Account also checks its currency with that read, three times over.
    await act(() => new Promise<void>((done) => setTimeout(done, 2000)));
    expect(inside().getByText(/^(Could not|Couldn't) open/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(await row(app)).toEqual([at.renamed]);

    app.readAgain();
    await app.user.keyboard('{Escape}');
    await app.settle();
    await app.open();
    await waitFor(() => {
      expect(field()).toBeEnabled();
    });
    expect(field()).toHaveValue('Travel');
  });
});
