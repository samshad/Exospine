/** Plan §10 and §11 B7 (QB2): each button of a question box does its action once. */
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { removedFileName } from '@/domain/sync/drive-files';

import { setDevicePreferenceStatement } from '../../db/repositories/device-preferences-repository';

import { entries, uploaded } from '../../db/__tests__/helpers/sync-data';
import { createWorld, type Device } from '../../db/__tests__/helpers/sync-devices';
import { tieId } from '../../db/__tests__/helpers/sync-replace-rows';
import { numberedItems, safetyFiles } from '../../db/__tests__/helpers/sync-scenarios';
import {
  BOXES,
  BRAKE,
  type Box,
  boxOf,
  closeBoxes,
  ERASED,
  JOIN,
  openBox,
  REMOVED,
  WRONG,
} from './helpers/sync-boxes';
import type { OpenBox } from './helpers/sync-boxes';
import { DATA, SLOW, must } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(async () => {
  await closeBoxes();
  cleanup();
  world.end();
});

/** Id to amount. */
const money = async (device: Device) =>
  Object.fromEntries((await entries(device)).map((row) => [row.id, row.amount]));
const inDrive = async (device: Device) =>
  Object.fromEntries(
    (await uploaded(world.drive, device)).entries.map((row) => [row.id, row.amount]),
  );
const reasons = () => safetyFiles(world.drive).map((file) => file.properties.reason);

const BOTH = { rent: 1100, tea: 1200 };
const ALL = numberedItems(22);
/** What is left of the 22 after 21 were deleted elsewhere. */
const LEFT = { e022: 1022 };

interface Answer {
  box: Box;
  name: string;
  call: string;
  /** The whole outcome, on both Devices and in Drive. */
  outcome: (held: OpenBox) => Promise<void>;
}

async function startedAgain({ b }: OpenBox) {
  expect(await money(b)).toEqual({ rent: 1200 });
  expect(await inDrive(b)).toEqual({ rent: 1200 });
  const names = world.drive.files().map((file) => file.name);
  expect(names).not.toContain(removedFileName((await tieId(b)) ?? ''));
  expect(reasons()).toEqual([]);
}

const ANSWERS: readonly Answer[] = [
  {
    box: JOIN,
    name: 'Combine',
    call: 'combine',
    async outcome({ a, b }) {
      await a?.check();
      expect(await money(b)).toEqual(BOTH);
      expect(await money(must(a))).toEqual(BOTH);
      expect(await inDrive(b)).toEqual(BOTH);
      expect(reasons()).toEqual([]);
    },
  },
  {
    box: JOIN,
    name: 'Replace with my Drive data',
    call: 'replace',
    async outcome({ a, b }) {
      expect(await money(b)).toEqual({ rent: 1100 });
      expect(await money(must(a))).toEqual({ rent: 1100 });
      expect(reasons()).toEqual(['replace']);
    },
  },
  {
    box: BRAKE,
    name: 'Apply',
    call: 'applyDeletions',
    async outcome({ a, b }) {
      expect(await money(b)).toEqual(LEFT);
      expect(await money(must(a))).toEqual(LEFT);
      expect(await inDrive(b)).toEqual(LEFT);
      expect(reasons()).toEqual(['brake']);
    },
  },
  {
    box: BRAKE,
    name: 'Keep them',
    call: 'keepItems',
    async outcome({ a, b }) {
      await a?.check();
      expect(await money(b)).toEqual(ALL);
      expect(await money(must(a))).toEqual(ALL);
      expect(await inDrive(b)).toEqual(ALL);
      expect(reasons()).toEqual([]);
    },
  },
  { box: ERASED, name: 'Start Again', call: 'startAgain', outcome: startedAgain },
  { box: REMOVED, name: 'Start Again', call: 'startAgain', outcome: startedAgain },
];

const PRESSES = [
  {
    press: 'pressed twice',
    run: async ({ user, button }: OpenBox, name: string) => {
      await user.dblClick(button(name));
    },
  },
  {
    press: 'a held Enter',
    run: async ({ user, button }: OpenBox, name: string) => {
      button(name).focus();
      await user.keyboard('{Enter>5/}');
    },
  },
];

const CASES = ANSWERS.flatMap((answer) =>
  PRESSES.map((press) => ({ ...answer, ...press, notice: answer.box.notice })),
);

describe('§11 B7 what a box says', () => {
  it.each(BOXES)('$notice: the question, what each answer does, and the buttons', async (box) => {
    const { dialog, button } = await openBox(world, box);

    expect(dialog).toHaveTextContent(box.asks);
    for (const effect of box.effects) expect(dialog).toHaveTextContent(effect);
    for (const name of box.choices) expect(button(name)).toBeEnabled();
    expect(screen.getAllByRole('button', { name: 'Close' }).length).toBeGreaterThan(0);
  });
});

describe('§10 a pressed button stays disabled until its action has answered', () => {
  it.each(CASES)('$notice "$name", $press: one action', async (entry) => {
    const held = await openBox(world, entry.box);
    const { b, app, button } = held;
    const others = entry.box.choices.filter((name) => name !== entry.name);
    for (const name of [entry.name, ...others]) expect(button(name)).toBeEnabled();
    const release = (['list', 'create', 'update'] as const).map((op) => b.net.hold(op));

    await entry.run(held, entry.name);

    await waitFor(() => {
      expect(button(entry.name)).toHaveAttribute('aria-disabled', 'true');
    }, SLOW);
    for (const name of others) expect(button(name)).toBeDisabled();
    await held.user.click(button(entry.name));
    expect(app.calls).toEqual([entry.call]);

    for (const each of release) each();
    await waitFor(() => {
      expect(boxOf(entry.box)).not.toBeInTheDocument();
    }, SLOW);
    await b.quiet();
    expect(app.calls).toEqual([entry.call]);
    expect(b.status().notices.map((one) => one.kind)).not.toContain(entry.notice);
    await entry.outcome(held);
    expect(screen.queryByText(entry.box.asks)).not.toBeInTheDocument();
  });
});

describe('§11 B7 the answers that leave Sync', () => {
  it.each([WRONG, ERASED, REMOVED])(
    '$notice "Clear This Device": the one Clear box opens, and nothing is cleared yet',
    async (box) => {
      const held = await openBox(world, box, '/');

      await held.user.dblClick(held.button('Clear This Device'));

      const typed = await screen.findByRole('textbox', { name: /Type CLEAR to confirm/ }, SLOW);
      expect(held.app.router.state.location.pathname).toBe(DATA);
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
      expect(screen.getByRole('dialog')).toContainElement(typed);
      expect(held.app.calls).toEqual([]);
      expect(await money(held.b)).toEqual({ rent: 1200 });
    },
  );

  // Last: after leaving for Google a browser loads the page anew, which one test file cannot.
  // A save is held, so the sign-in is still working at the second press (M5.1 plan, `signIn`).
  it.each(PRESSES)('"Sign in as that account", $press: leaves once', async ({ run }) => {
    const held = await openBox(world, WRONG);
    const { b, button } = held;
    const before = await money(b);
    let release = (): void => undefined;
    b.disk.meanwhile(/device_preferences/, () => new Promise<void>((done) => (release = done)));
    const saved = b.save('preference:held', [setDevicePreferenceStatement('syncDeviceName', 'x')]);

    await run(held, 'Sign in as that account');

    expect(button('Sign in as that account')).toHaveAttribute('aria-disabled', 'true');
    expect(button('Clear This Device')).toBeDisabled();
    expect(b.login.count('leave')).toBe(0);
    release();
    await saved;
    await waitFor(() => {
      expect(b.login.count('leave')).toBe(1);
    }, SLOW);
    await b.quiet();
    expect(b.login.count('leave')).toBe(1);
    expect(held.app.calls).toEqual([]);
    expect(await money(b)).toEqual(before);
  });
});
