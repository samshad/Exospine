/**
 * M5.5 build plan §6 & #36 D "Table entry_attachments", S2, S3, S20:
 * each saved Attachment row carries the uploaded file's Drive id, name, type, and size,
 * ordered oldest first by created_at — both when saved with finished uploads and on late link.
 */
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient, SqlValue } from '../client/db-client';
import { openSaves, type Saves } from './helpers/attachment-saves';
import {
  GROCERIES,
  groceries,
  links,
  money,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  trashed,
} from './helpers/attachment-saves-rows';
import { pickHeld } from './helpers/attachment-saves-s4';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

type Row = Record<string, SqlValue>;

const savedRowsOf = async (app: Saves, entryId: string) => {
  const client = app.device.database.client as DbClient;
  const rows = await client.query<Row>(
    `SELECT entry_id, drive_file_id, file_name, media_type, size, created_at
      FROM entry_attachments WHERE entry_id = ? ORDER BY created_at ASC, rowid ASC`,
    [entryId],
  );
  return rows.map((row) => ({
    fileName: row.file_name,
    mediaType: row.media_type,
    size: row.size,
    driveFileId: row.drive_file_id,
  }));
};

const driveIdOf = (app: Saves, name: string) => {
  const matches = app.drive.files().filter((file) => file.name === name);
  expect(matches).toHaveLength(1);
  const id = matches[0]?.id;
  expect(typeof id).toBe('string');
  expect(id).not.toBe('');
  return id;
};

async function expectLinkedToDrive(app: Saves) {
  const rows = await savedRowsOf(app, 'e1');
  expect(rows).toHaveLength(2);
  const zDriveId = driveIdOf(app, 'z.png');
  const aDriveId = driveIdOf(app, 'a.png');

  expect(zDriveId).not.toBe(aDriveId);
  expect(rows).toEqual([
    { fileName: 'z.png', mediaType: 'image/png', size: 8, driveFileId: zDriveId },
    { fileName: 'a.png', mediaType: 'image/png', size: 8, driveFileId: aDriveId },
  ]);
  expect(await links(app.device)).toEqual(['e1 a.png', 'e1 z.png', NEIGHBOUR_LINK]);
  expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
  expect(app.messages()).toEqual([]);
  expect(trashed(app.drive)).toEqual([]);
}

describe('saved Attachment rows point at the uploaded Drive files', () => {
  it('finished save stores each file metadata and its Drive file id, oldest first', async () => {
    const app = await openSaves(world);
    const z = await app.upload('z.png');
    const a = await app.upload('a.png');

    expect(await app.saveNew(groceries(), { add: [z, a] })).toBeNull();
    await app.settled();

    await expectLinkedToDrive(app);
  });

  it('late link stores each file metadata and its Drive file id, oldest first', async () => {
    const app = await openSaves(world);
    const { ids, release } = await pickHeld(app, 'z.png', 'a.png');

    expect(await app.saveNew(groceries(), { add: ids })).toBeNull();
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);

    release();
    await app.settled();

    await expectLinkedToDrive(app);
  });
});
