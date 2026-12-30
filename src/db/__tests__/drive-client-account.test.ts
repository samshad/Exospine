// @vitest-environment node
/**
 * SRS 02 and build plan §6, §8: data of account A never goes to the Drive of account B. The Drive
 * client called directly: the requests of one call go out for the account of its start, or not at
 * all, and the call then answers `signed-out`.
 */
import { describe, expect, it } from 'vitest';

import { utcMillis } from '@/domain';

import { createDriveClient } from '../sync/drive-client';
import type { DrivePort } from '../sync/drive-port';
import { DRIVE_ORIGIN } from '../sync/drive-request';

const SIGNED_OUT = { ok: false, error: { fault: 'signed-out' } };
const LARGE = 'x'.repeat(5 * 1024 * 1024 + 16);

/** The session: who is signed in now, and the token that goes with it. */
function makeClient(answer: (method: string, change: () => void) => Response, next?: string) {
  let account: string | undefined = 'account-1';
  let release: () => void = () => undefined;
  let held: Promise<void> | undefined;
  const sent: [string, string][] = [];
  const change = () => {
    account = next;
  };
  const client = createDriveClient({
    fetch: (url, init) => {
      const request = new Request(url, init);
      const bearer = request.headers.get('authorization')?.replace('Bearer ', '') ?? '';
      sent.push([request.method, bearer]);
      return Promise.resolve(answer(request.method, change));
    },
    token: async () => {
      await held;
      return account === 'account-1' ? 'token-a' : 'token-b';
    },
    account: () => account,
    now: () => utcMillis(1_700_000_000_000),
  });
  return {
    client,
    sent,
    change,
    /** The next token is not there until `release`, as while the held one is renewed. */
    hold() {
      held = new Promise((done) => {
        release = done;
      });
    },
    release: () => {
      release();
    },
  };
}

const CALLS: [string, string, (client: DrivePort) => Promise<unknown>][] = [
  ['list', 'GET', (client) => client.list()],
  ['download', 'GET', (client) => client.download('f1')],
  ['create', 'POST', (client) => client.create('v1-device-a.json', {}, 'data of A')],
  ['update', 'PATCH', (client) => client.update('f1', {}, 'data of A')],
  ['remove', 'DELETE', (client) => client.remove('f1')],
];

const unauthorised = () => new Response('{"error":{"code":401}}', { status: 401 });

describe.each([
  ['another account', 'account-2'],
  ['signed out', undefined],
])('§8: the account changes in the middle of a call: %s', (_name, next) => {
  it.each(CALLS)('%s: while the token is renewed, nothing is sent', async (_call, _m, call) => {
    const session = makeClient(() => new Response('{}'), next);
    session.hold();
    const result = call(session.client);
    session.change();
    session.release();

    expect(await result).toEqual(SIGNED_OUT);
    expect(session.sent).toEqual([]);
  });

  it.each(CALLS)('%s: after a 401, it is not asked again', async (_call, method, call) => {
    const session = makeClient((_sent, change) => {
      change();
      return unauthorised();
    }, next);

    expect(await call(session.client)).toEqual(SIGNED_OUT);
    expect(session.sent).toEqual([[method, 'token-a']]);
  });

  it('list: with a next page announced, that page is not asked for', async () => {
    const session = makeClient((_sent, change) => {
      change();
      return new Response('{"files":[],"nextPageToken":"page-2"}');
    }, next);

    expect(await session.client.list()).toEqual(SIGNED_OUT);
    expect(session.sent).toEqual([['GET', 'token-a']]);
  });

  it.each([
    ['create', 'POST', (client: DrivePort) => client.create('v1-device-a.json', {}, LARGE)],
    ['update', 'PATCH', (client: DrivePort) => client.update('f1', {}, LARGE)],
  ])('a large %s opened as A: the content is not sent', async (_call, method, call) => {
    const location = `${DRIVE_ORIGIN}/upload/drive/v3/files?upload_id=abc`;
    const session = makeClient((_sent, change) => {
      change();
      return new Response(null, { status: 200, headers: { location } });
    }, next);

    expect(await call(session.client)).toEqual(SIGNED_OUT);
    expect(session.sent).toEqual([[method, 'token-a']]);
  });
});
