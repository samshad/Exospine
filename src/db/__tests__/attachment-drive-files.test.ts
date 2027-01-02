// @vitest-environment node
/** Build plan §4: the folder, and what is done with a file that is there. */
import { describe, expect, it } from 'vitest';

import {
  FOLDER_TYPE,
  fakeGoogle,
  folderRow,
  gid,
  never,
  quiet,
  stored,
  TEXT,
  uploadFile,
  type FakeGoogle,
} from './helpers/attachment-drive-google';

const OK = { ok: true, value: undefined };
const upload = (g: FakeGoogle, id = 'drive-id-1') =>
  g.drive.upload(uploadFile({ driveFileId: gid(id) }), quiet, never());
const parents = (g: FakeGoogle) =>
  g.of('session').map((s) => (s.body as { parents: string[] }).parents);

describe('attachment-drive: the folder', () => {
  it('is found by its mark, not by its name, and not in the trash', async () => {
    const google = fakeGoogle(
      stored(gid('same-name'), { name: 'Exospine', mimeType: FOLDER_TYPE }),
      folderRow(gid('binned'), { trashed: true, createdTime: '2026-01-01T00:00:00.000Z' }),
      folderRow(gid('other-mark'), {
        appProperties: { folder: 'exports' },
        createdTime: '2026-01-01T00:00:00.000Z',
      }),
      folderRow(gid('renamed'), { name: 'Receipts' }),
    );

    expect(await google.drive.folder()).toEqual({ ok: true, value: gid('renamed') });
    expect(google.of('make')).toEqual([]);
  });

  it('of two, the oldest counts', async () => {
    const google = fakeGoogle(
      folderRow(gid('younger'), { createdTime: '2026-06-01T00:00:00.000Z' }),
      folderRow(gid('oldest'), { createdTime: '2026-02-01T00:00:00.000Z' }),
    );

    expect(await google.drive.folder()).toEqual({ ok: true, value: gid('oldest') });
  });

  it.each([
    ['none at all', []],
    ['only one in the trash', [folderRow(gid('binned'), { trashed: true })]],
  ])('%s: one named "Exospine" with the mark is made', async (_name, files) => {
    const google = fakeGoogle(...files);

    expect(await google.drive.folder()).toEqual({ ok: true, value: gid('made-1') });
    expect(google.of('make')).toHaveLength(1);
    expect(google.store.get(gid('made-1'))).toMatchObject({
      name: 'Exospine',
      mimeType: FOLDER_TYPE,
      appProperties: { folder: 'attachments' },
    });
  });

  it('is asked for once in a session, also by two uploads at the same moment', async () => {
    const google = fakeGoogle();

    expect(await Promise.all([upload(google, 'a'), upload(google, 'b')])).toEqual([OK, OK]);
    expect(await upload(google, 'c')).toEqual(OK);
    expect(await google.drive.folder()).toEqual({ ok: true, value: gid('made-1') });

    expect(google.of('list')).toHaveLength(1);
    expect(google.of('make')).toHaveLength(1);
    expect(parents(google)).toEqual([[gid('made-1')], [gid('made-1')], [gid('made-1')]]);
  });

  it('a look that failed is not kept: the next call asks again', async () => {
    const google = fakeGoogle(folderRow(gid('folder-1')));
    google.react.list = (nth) => (nth === 1 ? 'network' : undefined);

    expect(await google.drive.folder()).toEqual({ ok: false, error: { fault: 'offline' } });
    expect(await google.drive.folder()).toEqual({ ok: true, value: gid('folder-1') });
  });

  it('removed in Drive before an upload: looked for once more, and the file goes in', async () => {
    const google = fakeGoogle(folderRow(gid('folder-1')));
    expect(await upload(google, 'a')).toEqual(OK);
    google.store.delete(gid('folder-1'));

    expect(await upload(google, 'b')).toEqual(OK);

    expect(google.of('list')).toHaveLength(2);
    expect(google.store.get(gid('b'))).toMatchObject({ content: TEXT, parents: [gid('made-1')] });
  });

  it('moved to the trash between two uploads: the next file is not put in the trash', async () => {
    const google = fakeGoogle(folderRow(gid('folder-1')));
    expect(await upload(google, 'a')).toEqual(OK);
    Object.assign(google.store.get(gid('folder-1')) ?? {}, { trashed: true });

    expect(await upload(google, 'b')).toEqual(OK);

    expect(google.store.get(gid('b'))).toMatchObject({ content: TEXT, parents: [gid('made-1')] });
    expect(google.store.get(gid('made-1'))).toMatchObject({ trashed: false });
  });

  it('removed as the session is asked for: looked for once more, and the file goes in', async () => {
    const google = fakeGoogle(folderRow(gid('folder-1')));
    google.react.session = (nth) => {
      if (nth === 1) google.store.delete(gid('folder-1'));
      return undefined;
    };

    expect(await upload(google, 'b')).toEqual(OK);

    expect(parents(google)).toEqual([[gid('folder-1')], [gid('made-1')]]);
    expect(google.of('list')).toHaveLength(2);
    expect(google.store.get(gid('b'))).toMatchObject({ content: TEXT, parents: [gid('made-1')] });
  });

  it('when Drive keeps saying the parent is gone, it is looked for only once more', async () => {
    const google = fakeGoogle(folderRow(gid('folder-1')));
    google.react.session = () => ({
      status: 404,
      body: { error: { code: 404, errors: [{ reason: 'notFound' }] } },
    });

    expect((await upload(google)).ok).toBe(false);
    expect(google.of('session')).toHaveLength(2);
    expect(google.of('list')).toHaveLength(2);
    expect(google.of('put')).toEqual([]);
  });
});

describe('attachment-drive: a file that is there', () => {
  it.each([
    [false, 'there'],
    [true, 'trashed'],
  ])('state of a file with trashed=%s is "%s"', async (trashed, value) => {
    const google = fakeGoogle(stored(gid('file-1'), { trashed }));

    expect(await google.drive.state(gid('file-1'))).toEqual({ ok: true, value });
  });

  it.each([
    ['state', (g: FakeGoogle) => g.drive.state(gid('file-1'))],
    ['download', (g: FakeGoogle) => g.drive.download(gid('file-1'), never())],
  ])('%s of a file that is not there is "gone"', async (_name, call) => {
    expect(await call(fakeGoogle())).toEqual({ ok: false, error: { fault: 'gone' } });
  });

  it('download gives the bytes and the type', async () => {
    const google = fakeGoogle(stored(gid('file-1'), { mimeType: 'image/heic', content: 'photo' }));

    const result = await google.drive.download(gid('file-1'), never());

    if (!result.ok) throw new Error(result.error.fault);
    expect(result.value.type).toBe('image/heic');
    expect(await result.value.text()).toBe('photo');
  });

  it('trash moves the file to the trash and never deletes it', async () => {
    const google = fakeGoogle(stored(gid('file-1')), stored(gid('neighbour')));

    expect(await google.drive.trash(gid('file-1'))).toEqual(OK);

    expect(google.store.get(gid('file-1'))).toMatchObject({ trashed: true, content: TEXT });
    expect(google.store.get(gid('neighbour'))).toEqual(stored(gid('neighbour')));
    expect(google.sent.map((s) => s.method)).toEqual(['PATCH']);
    expect(google.of('trash')[0]?.body).toEqual({ trashed: true });
  });

  it('trash of a file that is gone counts as done, with no DELETE', async () => {
    const google = fakeGoogle();

    expect(await google.drive.trash(gid('file-1'))).toEqual(OK);
    expect(google.sent.map((s) => s.method)).toEqual(['PATCH']);
  });
});
