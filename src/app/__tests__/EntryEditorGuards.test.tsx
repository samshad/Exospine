import type { Statement } from '@/db';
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

// Makes the Categories list unreadable, so the editor cannot load.
const BREAK_CATEGORIES: Statement = {
  sql: 'ALTER TABLE categories RENAME COLUMN name TO label',
  params: [],
};

async function openEditor(start?: () => ReturnType<ReturnType<typeof memoryStart>>) {
  const { router } = renderApp({
    path: '/entries',
    seed: ONBOARDED,
    ...(start ? { start } : {}),
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const [link] = await screen.findAllByRole('link', { name: 'New Entry' });
  if (!link) throw new Error('no New Entry link');
  await user.click(link);
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  return { user, dialog, router };
}

describe('Entry editor when a list cannot be read', () => {
  it('cannot be saved, so nothing is flagged on fields that are not drawn', async () => {
    renderApp({ path: '/entries/new', seed: [...ONBOARDED, BREAK_CATEGORIES] });
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    const save = within(dialog).getByRole('button', { name: 'Save' });
    const saveMore = within(dialog).getByRole('button', { name: 'Save & add another' });
    await waitFor(() => {
      expect(within(dialog).queryByLabelText('Amount')).not.toBeInTheDocument();
      expect(save).toBeDisabled();
    });
    expect(saveMore).toBeDisabled();
  });
});

describe('Keep Editing', () => {
  it('returns focus to the field that had it', async () => {
    const { user, dialog } = await openEditor();
    const amount = within(dialog).getByLabelText('Amount');
    await user.type(amount, '5');
    await user.keyboard('{Escape}');
    const prompt = await screen.findByRole('dialog', { name: 'Discard changes?' });
    await user.click(within(prompt).getByRole('button', { name: 'Keep Editing' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).not.toBeInTheDocument();
    });
    expect(amount).toHaveFocus();
  });

  it('returns focus to the button that tried to close', async () => {
    const { user, dialog } = await openEditor();
    await user.type(within(dialog).getByLabelText('Amount'), '5');
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
    await user.click(cancel);
    const prompt = await screen.findByRole('dialog', { name: 'Discard changes?' });
    await user.click(within(prompt).getByRole('button', { name: 'Keep Editing' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).not.toBeInTheDocument();
    });
    expect(cancel).toHaveFocus();
  });
});

describe('Closing while a save is in flight', () => {
  it('waits for the save instead of asking to discard', async () => {
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let slow = false;
    const base = memoryStart(ONBOARDED);
    const start = async () => {
      const result = await base();
      if (result.kind === 'ready') {
        const write = result.database.tracker.write.bind(result.database.tracker);
        result.database.tracker.write = async (key, statements) => {
          if (slow) await gate;
          return write(key, statements);
        };
      }
      return result;
    };
    const { user, dialog, router } = await openEditor(start);
    await user.type(within(dialog).getByLabelText('Amount'), '8');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    slow = true;
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/entries/new');
    await act(async () => {
      release();
      await gate;
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New entry' })).not.toBeInTheDocument();
    });
    expect(router.state.location.pathname).toBe('/entries');
  });
});
