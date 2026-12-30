/**
 * Plan §13 (QB2), rows Combine or Replace and Brake: after a change, "Answered: not asked again";
 * untouched, "Asked again; Sync still paused". "Cut off" is §10's, tested in QB1.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { addEntry, deviceFiles } from '../../db/__tests__/helpers/sync-data';
import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import { BRAKE, boxClosed, boxOf, JOIN, openBox, type OpenBox } from './helpers/sync-boxes';
import { ANSWERS, money, reasons } from './helpers/sync-outcomes';
import { DATA, noticeLine, pageDrawn, SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
});

const LEAVES = [
  {
    how: 'Back',
    async leave({ app }: OpenBox) {
      await act(async () => app.router.navigate(-1));
      await boxClosed();
      // With the box open, Back may close the box alone or leave the page.
      if (app.router.state.location.pathname !== DATA) {
        await act(async () => app.router.navigate(DATA));
      }
    },
  },
  {
    how: 'Reload',
    async leave({ app }: OpenBox) {
      await act(() => app.reload());
    },
  },
];

const ANSWERED = ANSWERS.filter(({ box }) => box === JOIN || box === BRAKE).flatMap((answer) =>
  LEAVES.map((left) => ({ ...answer, ...left, notice: answer.box.notice })),
);

describe('§13 answered: not asked again', () => {
  it.each(ANSWERED)('$notice "$name", then $how', async (row) => {
    const held = await openBox(world, row.box, DATA, { from: '/overview' });
    const copies = reasons(world.drive);
    await held.user.click(held.button(row.name));
    await boxClosed();
    await act(() => held.b.quiet());
    await row.outcome(held, world.drive, copies);

    await row.leave(held);
    await act(() => held.b.check());
    await act(async () => held.a?.check());

    await pageDrawn();
    await screen.findByText(/^Up to date\. Last upload /, {}, SLOW);
    expect(screen.queryByText(row.box.asks)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Answer' })).not.toBeInTheDocument();
    expect(boxOf(row.box)).not.toBeInTheDocument();
    expect(held.b.status().notices.map((one) => one.kind)).not.toContain(row.notice);
    await row.outcome(held, world.drive, copies);
  });
});

const UNTOUCHED = [JOIN, BRAKE].flatMap((box) =>
  LEAVES.map((left) => ({ ...left, box, notice: box.notice })),
);

const driveNow = () =>
  Object.fromEntries(deviceFiles(world.drive).map((file) => [file.name, file.text]));

describe('§13 untouched: asked again, and Sync still paused', () => {
  it.each(UNTOUCHED)('$notice, $how', async (row) => {
    const held = await openBox(world, row.box, DATA, { from: '/overview' });
    const { a, b } = held;
    if (!a) throw new Error('two Devices wanted (test)');
    await act(async () => a.check());
    const before = await money(b);
    const files = driveNow();

    await row.leave(held);
    await act(async () => {
      await addEntry(b, 'mine-later', 9000);
      await b.check();
    });
    // Nothing of `b` is uploaded while it is asked.
    expect(driveNow()).toEqual(files);
    await act(async () => {
      await addEntry(a, 'theirs-later', 9000);
      await a.quiet();
      await b.check();
    });

    // And nothing of `a` is merged.
    expect(await money(b)).toEqual({ ...before, 'mine-later': 1200 });
    expect(await money(a)).not.toHaveProperty('mine-later');
    expect(b.status().notices.map((one) => one.kind)).toContain(row.notice);
    const line = noticeLine(await screen.findByText(row.box.asks, {}, SLOW));
    expect(boxOf(row.box)).not.toBeInTheDocument();
    await pageDrawn();
    await held.user.click(within(line).getByRole('button', { name: 'Answer' }));
    const dialog = await screen.findByRole('dialog', { name: row.box.title }, SLOW);
    for (const name of row.box.choices) {
      await waitFor(() => {
        expect(within(dialog).getByRole('button', { name })).toBeEnabled();
      }, SLOW);
    }
    expect(held.app.calls).toEqual([]);
  });
});
