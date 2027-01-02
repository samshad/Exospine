// @vitest-environment node
/** Build plan §4: the faults of M5.2's client, at every step of the Attachment client. */
import { describe, expect, it } from 'vitest';

import {
  fakeGoogle,
  folderRow,
  gid,
  never,
  quiet,
  stored,
  uploadFile,
  type Answer,
  type FakeGoogle,
  type Reaction,
  type Step,
} from './helpers/attachment-drive-google';

type Result = { ok: true } | { ok: false; error: unknown };

const upload = (g: FakeGoogle) => g.drive.upload(uploadFile(), quiet, never());

const STEPS: [Step, (g: FakeGoogle) => Promise<Result>][] = [
  ['id', (g) => g.drive.newFileId()],
  ['list', (g) => g.drive.folder()],
  ['make', (g) => g.drive.folder()],
  ['session', upload],
  ['put', upload],
  ['state', (g) => g.drive.state(gid('file-1'))],
  ['download', (g) => g.drive.download(gid('file-1'), never())],
  ['trash', (g) => g.drive.trash(gid('file-1'))],
];

/** A Drive in which the call that has this step works. */
const googleFor = (step: Step) =>
  fakeGoogle(...(step === 'make' ? [] : [folderRow(gid('folder-1'))]), stored(gid('file-1')));

const refusal = (status: number, reason: string, headers?: Record<string, string>): Answer => ({
  status,
  body: { error: { code: status, errors: [{ reason }] } },
  ...(headers === undefined ? {} : { headers }),
});

const FAULTS: [string, Reaction, object][] = [
  ['no connection', 'network', { fault: 'offline' }],
  ['401 twice', refusal(401, 'authError'), { fault: 'signed-out' }],
  ['429', refusal(429, 'rateLimitExceeded'), { fault: 'busy' }],
  ['500', { status: 500 }, { fault: 'busy' }],
  [
    '503 with Retry-After',
    refusal(503, 'backendError', { 'retry-after': '12' }),
    { fault: 'busy', retryAfterMs: 12_000 },
  ],
  ['403 rateLimitExceeded', refusal(403, 'rateLimitExceeded'), { fault: 'busy' }],
  ['403 userRateLimitExceeded', refusal(403, 'userRateLimitExceeded'), { fault: 'busy' }],
  ['403 dailyLimitExceeded', refusal(403, 'dailyLimitExceeded'), { fault: 'busy' }],
  ['403 storageQuotaExceeded', refusal(403, 'storageQuotaExceeded'), { fault: 'full' }],
  ['403 forbidden', refusal(403, 'forbidden'), { fault: 'failed' }],
  ['400', refusal(400, 'badRequest'), { fault: 'failed' }],
];

describe.each(STEPS)('attachment-drive: a fault at the step "%s"', (step, call) => {
  it.each(FAULTS)('%s', async (_name, reaction, error) => {
    const google = googleFor(step);
    google.react[step] = () => reaction;

    expect(await call(google)).toEqual({ ok: false, error });
    expect(google.of(step).length).toBeGreaterThan(0);
  });

  it('one 401: a fresh token is asked for, and the call works', async () => {
    const google = googleFor(step);
    google.react[step] = (nth) => (nth === 1 ? refusal(401, 'authError') : undefined);

    expect((await call(google)).ok).toBe(true);
    expect(google.freshAsked).toContain(true);
  });

  it('no token: signed-out, and nothing is sent', async () => {
    const google = googleFor(step);
    google.session.signedOut = true;

    expect(await call(google)).toEqual({ ok: false, error: { fault: 'signed-out' } });
    expect(google.sent).toEqual([]);
  });
});

describe('attachment-drive: a 404 where it is not about a file of ours', () => {
  it('at the PUT the session is over: failed, not gone', async () => {
    const google = googleFor('put');
    google.react.put = () => refusal(404, 'notFound');

    expect(await upload(google)).toEqual({ ok: false, error: { fault: 'failed' } });
  });
});

describe('attachment-drive: a PUT that Drive has not finished', () => {
  it('answered 308 is not "ok": the file is not stored', async () => {
    const google = googleFor('put');
    google.react.put = () => ({ status: 308 });

    expect((await upload(google)).ok).toBe(false);
    expect(google.of('put').length).toBeGreaterThan(0);
  });
});

describe.each([
  ['another account', 'account-2'],
  ['signed out', undefined],
])('attachment-drive: the account changes in the middle of a call (%s)', (_name, next) => {
  it.each([
    ['while the folder is looked for', 'list', 'make', []],
    ['while the session is opened', 'session', 'put', [folderRow(gid('folder-1'))]],
    ['at a 401 of the PUT', 'put', 'make', [folderRow(gid('folder-1'))]],
  ] as const)('%s: nothing more is sent', async (_when, at, after, files) => {
    const google = fakeGoogle(...files);
    google.react[at] = () => {
      google.session.account = next;
      return at === 'put' ? refusal(401, 'authError') : undefined;
    };

    expect(await upload(google)).toEqual({ ok: false, error: { fault: 'signed-out' } });
    expect(google.of(at)).toHaveLength(1);
    expect(google.of(after)).toEqual([]);
    expect(google.steps().at(-1)).toBe(at);
  });
});
