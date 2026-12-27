/** The Budget or Goal form in which Delete was pressed waits for that Delete (#700). */
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE, openKeptApp } from './helpers/kept-app';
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

/** A write that puts a row on a deleted Account is refused, not kept. */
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

/** Off either way: the form's Delete can be `aria-disabled`. */
const isOff = (element: HTMLElement) => element.matches(':disabled, [aria-disabled="true"]');

/** The Account form has no Delete. */
describe.each(REOPENED.filter(({ form }) => form !== 'Edit account'))(
  '$form, Delete pressed while storage refuses',
  (at) => {
    const editor = () => screen.queryByRole('dialog', { name: at.form });
    const inside = () => within(screen.getByRole('dialog', { name: at.form }));
    const button = (name: string) => inside().getByRole('button', { name });

    const deleteRefused = async () => {
      const app = await openKeptApp('/accounts', at.seed);
      opened = app;
      await screen.findByRole('navigation', { name: 'Workspaces' });
      await app.go(at.path);
      await screen.findByRole('dialog', { name: at.form });
      const second = await inside().findByLabelText(at.second);
      await app.user.clear(second);
      await app.user.type(second, at.typed);
      app.refuse();
      await app.user.click(button('Delete'));
      await app.settle();
      expect(app.unsaved()).toBe(1);
      return app;
    };

    it('is locked, then closes with the row and never says "Saved."', async () => {
      const app = await deleteRefused();
      expect(inside().getByLabelText(at.field)).toBeDisabled();
      expect(inside().getByText(KEPT_LINE)).toBeVisible();
      for (const name of ['Save', 'Delete', 'Archive']) expect(isOff(button(name))).toBe(true);
      expect(button('Cancel')).toBeEnabled();

      await app.mend();
      await waitFor(() => {
        expect(editor()).toBeNull();
      });
      expect(await app.query(at.row)).toEqual([]);
      expect(app.unsaved()).toBe(0);
      expect(screen.queryByText(SAVED_TEXT)).toBeNull();
    });

    it('refused for good: on again with what was typed', async () => {
      const app = await deleteRefused();
      await refuseForGood(app);
      await app.retry();
      expect(app.unsaved()).toBe(0);
      expect(inside().getByLabelText(at.field)).toBeEnabled();
      expect(inside().getByLabelText(at.second)).toHaveDisplayValue(at.typed);
      for (const name of ['Save', 'Delete']) expect(isOff(button(name))).toBe(false);
      expect(screen.queryByText(SAVED_TEXT)).toBeNull();
    });
  },
);
