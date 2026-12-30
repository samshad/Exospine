/** Plan §10 and §11 B7 (QB2): each button of a question box does its action once. */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setDevicePreferenceStatement } from '../../db/repositories/device-preferences-repository';

import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import { BOXES, boxOf, ERASED, openBox, REMOVED, WRONG } from './helpers/sync-boxes';
import type { OpenBox } from './helpers/sync-boxes';
import { ANSWERS, money, reasons } from './helpers/sync-outcomes';
import { DATA, SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
});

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
    // Each is the whole text of its element: nothing may stand before or after it there.
    for (const effect of box.effects) expect(within(dialog).getByText(effect)).toBeInTheDocument();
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
    const copies = reasons(world.drive);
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
    await entry.outcome(held, world.drive, copies);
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
