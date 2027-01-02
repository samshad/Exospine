/** Plan §4 and §5: `useAttachmentFiles`, what Drive has of a file, each fault as an answer. */
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useAttachmentFiles, type DriveFault } from '@/db';
import { createFakeAttachmentDrive, wrapperFor } from '@/db/testing';

import { createWorld, tick } from './helpers/sync-devices';
import { uploadDevice } from './helpers/sync-uploads';

const world = createWorld();
afterEach(() => {
  world.end();
});

const ID = 'fake-file-100';
const notAborted = () => new AbortController().signal;

/** A Device whose Drive holds one file of the five letters "hello". */
async function withOneFile() {
  const drive = createFakeAttachmentDrive();
  await drive.upload(
    {
      driveFileId: ID,
      id: 'row-1',
      name: 'a.png',
      mediaType: 'image/png',
      blob: new Blob(['hello'], { type: 'image/png' }),
    },
    () => undefined,
    notAborted(),
  );
  const { device } = await uploadDevice(world, {}, drive);
  const { result } = renderHook(() => useAttachmentFiles(), {
    wrapper: wrapperFor(device.database, device.queryClient),
  });
  return { device, drive, files: () => result.current };
}

type Download = Awaited<ReturnType<ReturnType<typeof useAttachmentFiles>['download']>>;

const textOf = async (answer: Download) => (answer.ok ? await answer.value.text() : answer.error);

describe('what Drive has of a file', () => {
  it('is there, and downloads as it went up', async () => {
    const { files } = await withOneFile();

    expect(await files().state(ID)).toEqual({ ok: true, value: 'there' });
    expect(await textOf(await files().download(ID, notAborted()))).toBe('hello');
  });

  it('is trashed once it is in the trash, and still downloads', async () => {
    const { drive, files } = await withOneFile();

    drive.putInTrash(ID);

    expect(await files().state(ID)).toEqual({ ok: true, value: 'trashed' });
    expect(await textOf(await files().download(ID, notAborted()))).toBe('hello');
  });

  it('is gone once Drive no longer has it', async () => {
    const { drive, files } = await withOneFile();

    drive.vanish(ID);

    expect(await files().state(ID)).toMatchObject({ ok: false, error: { fault: 'gone' } });
    expect(await files().download(ID, notAborted())).toMatchObject({
      ok: false,
      error: { fault: 'gone' },
    });
  });

  const faults: DriveFault[] = ['offline', 'signed-out', 'busy', 'full', 'gone', 'failed'];

  it.each(faults)('answers the fault %s, and does not throw', async (fault) => {
    const { drive, files } = await withOneFile();
    drive.failNext('state', fault);
    drive.failNext('download', fault);

    expect(await files().state(ID)).toMatchObject({ ok: false, error: { fault } });
    expect(await files().download(ID, notAborted())).toMatchObject({
      ok: false,
      error: { fault },
    });
  });
});

describe('a Drive that cannot be loaded', () => {
  it.each(['state', 'download'] as const)(
    'answers offline to %s, and the next call tries again',
    async (op) => {
      const { device, drive, files } = await withOneFile();
      const load = vi
        .fn(() => Promise.resolve(drive))
        .mockRejectedValueOnce(new Error('chunk not loaded'));
      device.database.attachmentDrive = load;
      const call = () => (op === 'state' ? files().state(ID) : files().download(ID, notAborted()));

      expect(await call()).toMatchObject({ ok: false, error: { fault: 'offline' } });
      expect(await call()).toMatchObject({ ok: true });
    },
  );
});

describe('a download that is given up', () => {
  it('answers failed while Drive is still answering', async () => {
    const { drive, files } = await withOneFile();
    drive.hold('download');
    const editor = new AbortController();
    const answer = files().download(ID, editor.signal);
    await tick();
    expect(drive.calls).toContain('download');

    editor.abort();

    expect(await answer).toMatchObject({ ok: false, error: { fault: 'failed' } });
    expect(drive.calls).not.toContain('trash');
  });

  it('answers failed when it was given up before the call', async () => {
    const { files } = await withOneFile();
    const editor = new AbortController();
    editor.abort();

    expect(await files().download(ID, editor.signal)).toMatchObject({
      ok: false,
      error: { fault: 'failed' },
    });
  });

  it('brings the file when nobody gives it up', async () => {
    const { drive, files } = await withOneFile();
    const release = drive.hold('download');
    const answer = files().download(ID, new AbortController().signal);
    await tick();

    release();

    expect(await textOf(await answer)).toBe('hello');
  });
});
