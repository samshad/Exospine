// @vitest-environment node
/** Build plan §4: 60 s without a byte is `offline`; an abort sends nothing more. */
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  fakeGoogle,
  folderRow,
  gid,
  never,
  quiet,
  uploadFile,
  type FakeGoogle,
} from './helpers/attachment-drive-google';

const OFFLINE = { ok: false, error: { fault: 'offline' } };
const FAILED = { ok: false, error: { fault: 'failed' } };

afterEach(() => {
  vi.useRealTimers();
});

/** An upload whose `PUT` is on its way and gets no answer by itself. */
async function stuckPut() {
  vi.useFakeTimers();
  const google = fakeGoogle(folderRow(gid('folder-1')));
  google.react.put = () => 'hang';
  const ended = vi.fn();
  const result = google.drive.upload(uploadFile(), quiet, never());
  void result.then(ended);
  await waitFor(google, 'put');
  const [xhr] = google.xhrs;
  if (xhr === undefined) throw new Error('no PUT on its way');
  return { google, result, ended, xhr };
}

/** Reading a blob is real work, so the timers move by 0 until the request is there. */
async function waitFor(google: FakeGoogle, step: 'session' | 'put') {
  await vi.waitFor(() => {
    expect(google.of(step)).toHaveLength(1);
  });
}

describe('attachment-drive: 60 s without a byte', () => {
  it('no byte at all: still waiting at 59 s, offline after 60 s, and the PUT is broken off', async () => {
    const { result, ended, xhr } = await stuckPut();

    await vi.advanceTimersByTimeAsync(59_000);
    expect(ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);

    expect(await result).toEqual(OFFLINE);
    expect(xhr.aborted).toBe(true);
  });

  it('a byte at 59 s: it goes on, and ends well long after 60 s', async () => {
    const { result, ended, xhr } = await stuckPut();

    for (const loaded of [2, 5, 8]) {
      await vi.advanceTimersByTimeAsync(59_000);
      xhr.progress(loaded);
    }
    await vi.advanceTimersByTimeAsync(59_000);
    expect(ended).not.toHaveBeenCalled();
    xhr.reply({ status: 200, body: { id: gid('drive-id-1') } });

    expect(await result).toEqual({ ok: true, value: undefined });
    expect(xhr.aborted).toBe(false);
  });

  it('the bytes stop half way: offline 60 s after the last one', async () => {
    const { result, ended, xhr } = await stuckPut();

    await vi.advanceTimersByTimeAsync(30_000);
    xhr.progress(5);
    await vi.advanceTimersByTimeAsync(59_000);
    expect(ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);

    expect(await result).toEqual(OFFLINE);
    expect(xhr.aborted).toBe(true);
  });
});

describe('attachment-drive: an abort', () => {
  it('before the upload: failed, and nothing is sent', async () => {
    const google = fakeGoogle(folderRow(gid('folder-1')));
    const stop = new AbortController();
    stop.abort();

    expect(await google.drive.upload(uploadFile(), quiet, stop.signal)).toEqual(FAILED);
    expect(google.of('session')).toEqual([]);
    expect(google.of('put')).toEqual([]);
  });

  it('while the session is opened: failed, and the file is not sent', async () => {
    vi.useFakeTimers();
    const google = fakeGoogle(folderRow(gid('folder-1')));
    google.react.session = () => 'hang';
    const stop = new AbortController();
    const result = google.drive.upload(uploadFile(), quiet, stop.signal);
    await waitFor(google, 'session');

    stop.abort();
    google.release();

    expect(await result).toEqual(FAILED);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(google.steps()).toEqual(['list', 'session']);
  });

  it('during the PUT: failed, the PUT is broken off and nothing more is sent', async () => {
    vi.useFakeTimers();
    const google = fakeGoogle(folderRow(gid('folder-1')));
    google.react.put = () => 'hang';
    const stop = new AbortController();
    const result = google.drive.upload(uploadFile(), quiet, stop.signal);
    await waitFor(google, 'put');

    stop.abort();

    expect(await result).toEqual(FAILED);
    expect(google.xhrs[0]?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(google.steps()).toEqual(['list', 'session', 'put']);
    expect(google.store.has(gid('drive-id-1'))).toBe(false);
  });
});
