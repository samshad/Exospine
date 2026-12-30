/**
 * Plan §11 (QB2): "A box opens only when the person presses the notice's button, so nothing covers
 * a form being typed in." The notice comes from the real Sync while an Entry form holds typed text.
 */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { removedFileName } from '@/domain/sync/drive-files';

import { entryStatement } from '../../db/__tests__/helpers/sync-data';
import { createWorld, type Device, type World } from '../../db/__tests__/helpers/sync-devices';
import { tieId } from '../../db/__tests__/helpers/sync-replace-rows';
import { deleteMany, numbered } from '../../db/__tests__/helpers/sync-scenarios';
import { setDevicePreferenceStatement } from '../../db/repositories/device-preferences-repository';
import { BRAKE, ERASED, type Box, boxOf, REMOVED } from './helpers/sync-boxes';
import { openApp, SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
});

interface Arrival {
  box: Box;
  /** Two Devices in step, and what then happens elsewhere to bring the notice. */
  setUp: (world: World) => Promise<{ b: Device; happens: () => Promise<void> }>;
}

async function inStep(world: World) {
  const a = await world.device({ seed: [entryStatement('rent')] });
  const b = await world.device();
  return { a, b };
}

const ARRIVALS: readonly Arrival[] = [
  {
    box: ERASED,
    async setUp(world) {
      const { a, b } = await inStep(world);
      return {
        b,
        happens: async () => {
          await a.database.sync.eraseAll();
          await a.quiet();
        },
      };
    },
  },
  {
    box: REMOVED,
    async setUp(world) {
      const { b } = await inStep(world);
      const name = removedFileName((await tieId(b)) ?? '');
      return { b, happens: () => Promise.resolve(void world.drive.seed(name, '{}')) };
    },
  },
  {
    box: BRAKE,
    async setUp(world) {
      const ids = numbered(22);
      const a = await world.device({
        seed: [
          ...ids.map((id) => entryStatement(id)),
          setDevicePreferenceStatement('syncDeviceName', 'Study laptop'),
        ],
      });
      const b = await world.device();
      return {
        b,
        happens: async () => {
          await deleteMany(a, ids.slice(0, 21));
          await a.quiet();
        },
      };
    },
  },
];

describe('§11 no box opens by itself over a form', () => {
  it.each(ARRIVALS)('$box.notice arrives while an Entry is typed', async ({ box, setUp }) => {
    const { b, happens } = await setUp(world);
    const app = await openApp(b, '/entries/new');
    const user = userEvent.setup();
    const amount = await screen.findByLabelText('Amount', {}, SLOW);
    const title = screen.getByLabelText('Title (optional)');
    await user.type(amount, '12');
    await user.type(title, 'Lunch with Sam');
    await b.quiet();
    expect(b.status().notices).toEqual([]);

    await act(happens);
    await act(() => b.check());

    await waitFor(() => {
      expect(b.status().notices.map((one) => one.kind)).toContain(box.notice);
    }, SLOW);
    // The notice is on the screen, so a box that opened by itself would be there by now.
    await screen.findByText(box.asks, {}, SLOW);
    await act(() => b.quiet());
    expect(boxOf(box)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: box.title })).not.toBeInTheDocument();
    expect(app.router.state.location.pathname).toBe('/entries/new');
    expect(screen.getByLabelText('Amount')).toBe(amount);
    expect(amount).toHaveDisplayValue('12');
    expect(title).toHaveDisplayValue('Lunch with Sam');
    expect(title).toHaveFocus();
    expect(app.calls).toEqual([]);
  });
});
