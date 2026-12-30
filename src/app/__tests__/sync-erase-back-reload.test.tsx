/**
 * Plan §13 (QB2), rows Erase box and Erase under way: with ERASE typed, "Back closes it, nothing
 * erased; Reload empties it"; untouched, "Closed"; under way, it "Goes on after Reload".
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { entryStatement } from '../../db/__tests__/helpers/sync-data';
import { createWorld, tick } from '../../db/__tests__/helpers/sync-devices';
import { fileNames } from '../../db/__tests__/helpers/sync-replace-rows';
import { money } from './helpers/sync-outcomes';
import { openApp, pageDrawn, SLOW, type SyncApp } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
});

const BOX = 'Erase All Data';

const driveNow = () =>
  Object.fromEntries(world.drive.files().map((file) => [file.name, file.text]));

/** `a` and `b` in step with `rent`; `b` shows Settings, `/overview` behind it. */
async function opened() {
  const a = await world.device({ seed: [entryStatement('rent')] });
  const b = await world.device();
  const app = await openApp(b, '/settings', { from: '/overview' });
  await pageDrawn();
  return { a, b, app, user: userEvent.setup() };
}

async function openErase(user: ReturnType<typeof userEvent.setup>) {
  const button = await screen.findByRole('button', { name: BOX }, SLOW);
  await waitFor(() => {
    expect(button).toBeEnabled();
  }, SLOW);
  await user.click(button);
  const dialog = await screen.findByRole('dialog', { name: BOX }, SLOW);
  const field = within(dialog).getByLabelText('Type ERASE to confirm');
  const confirm = within(dialog).getByRole('button', { name: BOX });
  return { dialog, field, confirm };
}

const LEAVES = [
  {
    how: 'Back',
    leave: async (app: SyncApp) => {
      await act(async () => app.router.navigate(-1));
    },
  },
  {
    how: 'Reload',
    leave: async (app: SyncApp) => {
      await act(() => app.reload());
      await pageDrawn();
    },
  },
];

const CASES = LEAVES.flatMap((left) => [
  { ...left, typed: 'ERASE' },
  { ...left, typed: '' },
]);

describe('§13 the Erase box', () => {
  it.each(CASES)('$how with "$typed" typed: closed, nothing erased', async ({ leave, typed }) => {
    const { b, app, user } = await opened();
    const files = driveNow();
    const box = await openErase(user);
    expect(box.confirm).toBeDisabled();
    if (typed) {
      await user.type(box.field, typed);
      expect(box.confirm).toBeEnabled();
    }

    await leave(app);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    }, SLOW);
    await act(() => b.check());
    expect(driveNow()).toEqual(files);
    expect(await money(b)).toEqual({ rent: 1200 });
    expect(b.status().job).toBeNull();
    if (app.router.state.location.pathname !== '/settings') {
      await act(async () => app.router.navigate('/settings'));
    }
    const again = await openErase(user);
    expect(again.field).toHaveDisplayValue('');
    expect(again.confirm).toBeDisabled();
  });
});

describe('§13 an Erase under way', () => {
  it('goes on after Reload', async () => {
    const { a, b, app, user } = await opened();
    const release = world.drive.hold('remove');
    const box = await openErase(user);
    await user.type(box.field, 'ERASE');
    await user.click(box.confirm);
    await waitFor(async () => {
      await tick();
      expect(world.drive.calls).toContain('remove');
    }, SLOW);
    expect(await money(b)).toEqual({ rent: 1200 });
    expect(b.status().job).toBe('erase');

    await act(() => app.reload());
    release();
    await act(() => b.check());

    await waitFor(() => {
      expect(b.status().job).toBeNull();
    }, SLOW);
    expect(await money(b)).toEqual({});
    expect(fileNames(world.drive)).toEqual(['v1-epoch.json']);
    await act(() => a.check());
    expect(a.status().notices.map((one) => one.kind)).toEqual(['erased']);
    expect(await money(a)).toEqual({ rent: 1200 });
  });
});
