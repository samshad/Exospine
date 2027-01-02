/** M5.5 build plan §6 "Undo": Mark paid or Skip with a photo, then Undo. */
import { undoRefusedText } from '@/domain';
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { ResolveResult } from '../hooks/resolve-input';
import { openSaves, type Saves } from './helpers/attachment-saves';
import { links, money } from './helpers/attachment-saves-rows';
import {
  dues,
  linked,
  PRESSES,
  resolveKept,
  seedBill,
  stored,
  WAITING,
} from './helpers/attachment-saves-s3';
import { attachmentMarkers, attachmentRows, entryRows } from './helpers/attachments';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const open = () => openSaves(world, { seed: [seedBill] });

async function undo(app: Saves, done: ResolveResult) {
  let answer: unknown = null;
  const error = await app.press(async ({ undo: hook }) => {
    answer = await hook.mutateAsync(done.undo);
  });
  expect(error).toBeNull();
  return answer as { undone: number; refused: { reason: 'changed'; count: number }[] };
}

const everything = async (app: Saves) => {
  const client = app.device.database.client as Parameters<typeof entryRows>[0];
  return [await entryRows(client), await attachmentRows(client), await attachmentMarkers(client)];
};

async function waitsAgain(app: Saves, ...photos: string[]) {
  expect(await money(app.device)).toEqual(stored([WAITING]));
  expect(await dues(app.device)).toEqual(['e1 2026-12-05']);
  expect(await links(app.device)).toEqual(linked(...photos));
}

describe.each(PRESSES)('Undo after %s', (_, action, after) => {
  it('the photo saved with it does not stop Undo, and stays on the bill', async () => {
    const app = await open();
    const receipt = await app.upload('a.png');
    const done = await resolveKept(app, action, [receipt]);
    expect(await money(app.device)).toEqual(stored(after));
    expect(await links(app.device)).toEqual(linked('e1 a.png'));

    expect(await undo(app, done)).toEqual({ undone: 1, refused: [] });

    await waitsAgain(app, 'e1 a.png');
  });

  it('a photo linked later: refused as changed, and every row stays', async () => {
    const app = await open();
    const release = app.drive.hold('upload');
    const { id } = app.pick('a.png');
    await waitFor(() => {
      expect(app.stateOf(id)).toBe('sending');
    });
    const done = await resolveKept(app, action, [id]);
    release();
    await app.settled();
    expect(await links(app.device)).toEqual(linked('e1 a.png'));
    const before = await everything(app);

    const answer = await undo(app, done);

    expect(answer.undone).toBe(0);
    expect(answer.refused.map(({ reason, count }) => [undoRefusedText(reason), count])).toEqual([
      ["Couldn't undo. It changed since.", 1],
    ]);
    expect(await everything(app)).toEqual(before);
    expect(await money(app.device)).toEqual(stored(after));
    expect(await links(app.device)).toEqual(linked('e1 a.png'));
  });

  it('with no photo, so no later link, Undo works', async () => {
    const app = await open();
    const done = await resolveKept(app, action, []);
    expect(await money(app.device)).toEqual(stored(after));

    expect(await undo(app, done)).toEqual({ undone: 1, refused: [] });

    await waitsAgain(app);
  });
});
