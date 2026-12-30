/**
 * The Drive HTTP calls of the REAL Drive client, built inside `StartupDeps.drive` from
 * `(token, account)`, answered from one fake Drive per account, chosen by the bearer token.
 */
import { vi } from 'vitest';

import { utcMillis } from '@/domain';

import type { StartupDeps } from '../../startup/start-database';
import { createDriveClient } from '../../sync/drive-client';
import type { DriveToken } from '../../sync/drive-port';
import { createFakeDrive, type FakeDrive } from '../../testing/fake-drive';
import { FAKE_REFRESH_ANSWER } from '../../testing/fake-login-port';
import { dataOf, entryStatement, holdings } from './sync-data';
import { createDevice, type Device, type PERSON, tick } from './sync-devices';
import { answerDrive } from './sync-wire-http';

export const TOKEN_A = 'token-a';
/** A's token after a renewal for A. */
export const TOKEN_A2 = 'token-a2';
export const TOKEN_B = 'token-b';

export interface Sent {
  method: string;
  url: string;
  /** The bearer token, without `Bearer`. */
  token: string;
  body: string;
}

export function createWire() {
  const drives = { a: createFakeDrive(), b: createFakeDrive() };
  const answers = { a: answerDrive(drives.a), b: answerDrive(drives.b) };
  /** These are answered 401. */
  const refused = new Set<string>();
  const sent: Sent[] = [];
  let open = 0;
  let beforeToken: (() => Promise<void>) | undefined;
  let afterAnswer: ((request: Sent) => void) | undefined;

  async function fetch(url: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    const token = (headers.get('authorization') ?? '').replace('Bearer ', '');
    const body = init.body == null ? '' : await new Response(init.body).text();
    const method = init.method ?? 'GET';
    const request = { method, url, token, body };
    sent.push(request);
    open += 1;
    try {
      const answer = token === TOKEN_B ? answers.b : answers.a;
      const response = refused.has(token)
        ? new Response('{"error":{"code":401}}', { status: 401 })
        : await answer(method, new URL(url), headers.get('content-type') ?? '', body);
      await tick(1);
      afterAnswer?.(request);
      return response;
    } finally {
      open -= 1;
    }
  }

  const drive: StartupDeps['drive'] = (token, account) => {
    const asked: DriveToken = async (options) => {
      const first = beforeToken;
      beforeToken = undefined;
      await first?.();
      return token(options);
    };
    return Promise.resolve(
      createDriveClient({ fetch, token: asked, account, now: () => utcMillis(Date.now()) }),
    );
  };

  return {
    drives,
    refused,
    sent,
    drive,
    token: TOKEN_A,
    inFlight: () => open,
    /** Runs `work` once, at the first ask for a token after a matching request was answered. */
    atTokenAfter(matches: (request: Sent) => boolean, work: () => Promise<void>) {
      afterAnswer = (request) => {
        if (!matches(request)) return;
        afterAnswer = undefined;
        beforeToken = work;
      };
    },
  };
}

export type Wire = ReturnType<typeof createWire>;

/**
 * A Device on the real Drive client, signed in as A, with nothing in Drive yet and `connect` not
 * yet called. It holds one Entry of $11.00.
 */
export async function createWireDevice(note = '') {
  fakeClock();
  const wire = createWire();
  const device = await createDevice(createFakeDrive(), {
    wire,
    connect: false,
    seed: [entryStatement('old', 1000, { amount: 1100 as never, note })],
  });
  return { wire, device };
}

/** The held token is spent two hours on, so the next ask goes to the login server. */
export function spendToken() {
  vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000);
}

/** For `afterEach` with `vi.useRealTimers()`: only the clock is faked, so waiting still works. */
export function fakeClock() {
  vi.useFakeTimers({ toFake: ['Date'] });
}

/** All the Device holds: the synced rows, `sync_state` and its own preferences (the tie). */
export const stateOf = async (device: Device) => ({
  rows: await holdings(device),
  sync: await device.query('SELECT * FROM sync_state'),
  preferences: await device.query('SELECT * FROM device_preferences'),
});

/** From now on the login server answers for this account, with this access token. */
export function answerFor(device: Device, account: typeof PERSON, accessToken: string) {
  const body = { ...FAKE_REFRESH_ANSWER, ...account, accessToken };
  device.login.answerRefresh({ status: 200, body });
}

/**
 * At the first ask for a token after `after` was answered, the held one is spent and the login
 * server answers for `account`. `held.state` is what the Device held at that moment.
 */
export function renewAfter(
  wire: Wire,
  device: Device,
  after: (request: Sent) => boolean,
  account: typeof PERSON,
  accessToken: string,
) {
  const held: { state?: Awaited<ReturnType<typeof stateOf>>; refreshes?: number } = {};
  wire.atTokenAfter(after, async () => {
    held.state = await stateOf(device);
    held.refreshes = device.login.count('refresh');
    answerFor(device, account, accessToken);
    spendToken();
  });
  return held;
}

export const isList = (request: Sent) => request.method === 'GET' && !request.url.includes('alt=');

export const namesIn = (drive: FakeDrive) => drive.files().map((file) => file.name);

/** The amounts of the Entries in each file of this Drive whose name starts so, by id. */
export function amountsIn(drive: FakeDrive, nameStart: string) {
  return drive
    .files()
    .filter((file) => file.name.startsWith(nameStart))
    .map((file) =>
      Object.fromEntries(dataOf(file.text).entries.map((row) => [row.id, row.amount])),
    );
}
