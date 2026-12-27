import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { Database } from '@/db';
import type { AccountId, EntryId } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ACCOUNT_GONE, deleteAccountElsewhere } from './helpers/deleted-account';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { closed, editor, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const chq = 'chq' as AccountId;

/** A duplicate of a saved Entry, with nothing typed, whose Save is held until `release`. */
async function saveHeld() {
  let release = (): void => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const opened: Database[] = [];
  const base = memoryStart([
    ...ONBOARDED,
    accountStatement(testAccount({ id: chq, name: 'Chequing' })),
    ...entrySeed([testEntry({ id: 'a' as EntryId, title: 'Lunch', accountId: chq })]),
  ]);
  const { router } = renderApp({
    path: '/entries/a',
    from: '/entries',
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await user.click(within(await editor('Edit entry')).getByRole('button', { name: 'Duplicate' }));
  const dialog = await editor('New entry');
  const [database] = opened;
  if (database === undefined) throw new Error('not open');
  const { client, tracker } = database;
  // The Entry that was copied goes first, so that its Account can be deleted elsewhere.
  const write = tracker.write.bind(tracker);
  const app = {
    write: (sql: string) => write('race' as Parameters<typeof write>[0], [{ sql, params: [] }]),
  };
  await app.write("DELETE FROM entries WHERE id = 'a'");
  await deleteAccountElsewhere(app, 'chq');
  let sent = false;
  tracker.write = async (key, statements) => {
    sent = true;
    await gate;
    return write(key, statements);
  };
  const type = async () => {
    await user.type(within(dialog).getByLabelText('Title (optional)'), ' out');
  };
  const save = async () => {
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => {
      expect(sent).toBe(true);
    });
  };
  const back = () => act(() => router.navigate(-1));
  const refuse = () =>
    act(async () => {
      release();
      await gate;
    });
  const count = () => client.query('SELECT id FROM entries');
  return { user, dialog, type, save, back, refuse, count };
}

describe('Back during a slow Save that is then refused', () => {
  it('says it with the reason, when nothing was typed and the editor closed', async () => {
    const { save, back, refuse, count } = await saveHeld();
    await save();
    await back();
    await closed('New entry');
    await refuse();
    expect(await screen.findByText("Couldn't save.")).toBeVisible();
    expect(screen.getByText(ACCOUNT_GONE)).toBeVisible();
    expect(await count()).toEqual([]);
  });

  it('keeps the editor and shows the reason in it, when something was typed', async () => {
    const { user, dialog, type, save, back, refuse } = await saveHeld();
    await type();
    await save();
    await back();
    const question = await screen.findByRole('dialog', { name: 'Discard changes?' });
    await refuse();
    await user.click(within(question).getByRole('button', { name: 'Keep Editing' }));
    expect(await within(dialog).findByText(ACCOUNT_GONE)).toHaveAttribute('role', 'alert');
    expect(screen.queryByText("Couldn't save.")).toBeNull();
  });
});
