/**
 * Plan §11 (QB2), all boxes: closing one does nothing to the data, and "Typed words (RESTORE,
 * ERASE, CLEAR) are emptied when a box closes". §13: Back closes, Reload empties.
 */
import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { holdings } from '../../db/__tests__/helpers/sync-data';
import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import * as danger from './helpers/sync-danger';
import { money, reasons } from './helpers/sync-outcomes';
import { DATA, must, pageDrawn, type SyncApp } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
});

type Opened = Awaited<ReturnType<typeof danger.openErase>>;
interface Kind {
  box: string;
  path: string;
  word: string;
  open: (user: danger.User, b: Parameters<typeof danger.openRestore>[1]) => Promise<Opened>;
}

const KINDS: readonly Kind[] = [
  { box: 'Restore', path: DATA, word: 'RESTORE', open: danger.openRestore },
  { box: 'Erase', path: danger.SETTINGS, word: 'ERASE', open: danger.openErase },
  { box: 'Clear', path: danger.SETTINGS, word: 'CLEAR', open: danger.openClear },
];

interface Way {
  how: string;
  leave: (at: { app: SyncApp; user: danger.User; box: Opened }) => Promise<unknown>;
}

const WAYS: readonly Way[] = [
  {
    how: 'its own button',
    leave: ({ user, box }) =>
      user.click(must(within(box.dialog).getAllByRole('button', { name: /^(Cancel|Close)$/ })[0])),
  },
  { how: 'Escape', leave: ({ user }) => user.keyboard('{Escape}') },
  { how: 'Back', leave: ({ app }) => act(async () => app.router.navigate(-1)) },
  {
    how: 'Reload',
    leave: async ({ app }) => {
      await act(() => app.reload());
      await pageDrawn();
    },
  },
];

const CASES = KINDS.flatMap((kind) => WAYS.map((way) => ({ ...kind, ...way })));

describe('§11 a closed box keeps all data, and its word is empty again', () => {
  it.each(CASES)('$box box on $path, $how', async ({ path, word, open, leave }) => {
    const { a, b } = await danger.twoInStep(world);
    const { app, user } = await danger.show(b, path, { from: '/overview' });
    const files = danger.driveNow(world);
    const rows = async () => [await holdings(a), await holdings(b)];
    const before = await rows();
    const box = await open(user, b);
    expect(box.confirm).toBeDisabled();
    await user.type(box.field, word);
    expect(box.confirm).toBeEnabled();

    await leave({ app, user, box });

    await danger.noBox();
    await act(() => b.check());
    await act(() => a.check());
    expect(app.calls).toEqual([]);
    expect(await money(b)).toEqual({ rent: 1200 });
    expect(await money(a)).toEqual({ rent: 1200 });
    expect(danger.driveNow(world)).toEqual(files);
    expect(reasons(world.drive)).toEqual([]);
    expect(b.status().job).toBeNull();
    expect(b.login.count('signOut')).toBe(0);

    if (app.router.state.location.pathname !== path) {
      await act(async () => app.router.navigate(path));
      await pageDrawn();
    }
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const again = await open(user, b);
    expect(again.field).toHaveDisplayValue('');
    expect(again.confirm).toBeDisabled();

    // Every row of both Devices is as before, and this Device is still tied.
    expect(await rows()).toEqual(before);
    expect(b.status().tie).toEqual({ email: 'person@example.com' });
  });
});
