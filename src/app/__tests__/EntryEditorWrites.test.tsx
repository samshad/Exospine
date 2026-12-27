import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

/** Opens a new Entry with an amount and Category, its writes held until `release`. */
async function openHeld() {
  let release = (): void => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let held = false;
  let writes = 0;
  const base = memoryStart(ONBOARDED);
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') {
      const write = result.database.tracker.write.bind(result.database.tracker);
      result.database.tracker.write = async (key, statements) => {
        if (held) {
          writes += 1;
          await gate;
        }
        return write(key, statements);
      };
    }
    return result;
  };
  renderApp({ path: '/entries/new', seed: ONBOARDED, start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await user.type(await within(dialog).findByLabelText('Amount'), '8');
  await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
  held = true;
  return {
    user,
    dialog,
    writes: () => writes,
    release: async () => {
      await act(async () => {
        release();
        await gate;
      });
    },
  };
}

describe('Every editor write goes through the one session', () => {
  it('a double press of Save writes one Entry', async () => {
    const { user, dialog, writes, release } = await openHeld();
    const save = within(dialog).getByRole('button', { name: 'Save' });
    await user.dblClick(save);
    await release();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New entry' })).not.toBeInTheDocument();
    });
    expect(writes()).toBe(1);
  });

  it('a double press of Save & add another writes one Entry', async () => {
    const { user, dialog, writes, release } = await openHeld();
    const more = within(dialog).getByRole('button', { name: 'Save & add another' });
    await user.dblClick(more);
    await release();
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    });
    expect(writes()).toBe(1);
  });

  it('a Save the queue is retrying keeps the editor open with its edits, and the editor says so', async () => {
    renderApp({
      path: '/entries/new',
      seed: ONBOARDED,
      start: memoryStart([
        ...ONBOARDED,
        {
          sql: `CREATE TRIGGER refuse_entry BEFORE INSERT ON entries
            BEGIN SELECT RAISE(ABORT, 'disk full'); END`,
          params: [],
        },
      ]),
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    await user.type(await within(dialog).findByLabelText('Amount'), '8');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.getByRole('dialog', { name: 'New entry' })).toBeVisible();
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('8');
  });
});
