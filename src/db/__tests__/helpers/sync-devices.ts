/**
 * Several whole databases, started through the real startup, on one fake Drive.
 *
 *   const world = createWorld();                  // afterEach(() => world.end())
 *   const a = await world.device({ seed });       // signed in, Sync running and quiet
 *   const b = await world.device();               // no data: joins without a question
 *   await a.save('entry:x', statements);
 *   await world.settle();                         // every Device quiet, each told to check
 */
import type { QueryClient } from '@tanstack/react-query';
import type { CurrencyCode } from '@/domain';
import type { SyncStatus } from '@/domain/sync/status';

import type { Statement } from '../../client/db-client';
import { newQueryClient } from '../../hooks/query-client';
import type { SaveKey } from '../../save/save-keys';
import type { AttachmentDrive } from '../../sync/attachment-drive';
import type { DriveToken } from '../../sync/drive-port';
import { type Database, type StartupDeps, startDatabase } from '../../startup/start-database';
import { createFakeDrive, type FakeDrive } from '../../testing/fake-drive';
import { createFakeLoginPort, FAKE_REFRESH_ANSWER } from '../../testing/fake-login-port';
import { fixedOwnership } from '../../testing/fake-tabs';
import { createMemoryClient, type MemoryClient } from '../../testing/memory-client';
import { createMemoryStorage } from '../../testing/memory-storage';
import { firstRunSeed } from '../../testing/seeds';
import { createDeviceDisk, createDeviceNet, type Life } from './sync-faults';

/** Kept from before any fake timers, so that waiting for quiet works under them too. */
const realTimeout = globalThis.setTimeout;
export const tick = (ms = 10) => new Promise<void>((done) => realTimeout(done, ms));

export const PERSON = { accountId: 'account-1', email: 'person@example.com' };
export const OTHER_PERSON = { accountId: 'account-2', email: 'other@example.com' };

export interface DeviceOptions {
  account?: typeof PERSON;
  /** Saved after the first-run seed and before Sync starts. */
  seed?: readonly Statement[];
  /** False: nothing at all is stored, as on a Device before first run. */
  firstRun?: boolean;
  /** False: started and signed in, but `connect` is not yet called. */
  connect?: boolean;
  /** The way to Attachment files; two Devices may share one. None: every upload fails. */
  attachmentDrive?: AttachmentDrive;
  /** The way to Drive in place of the fake port, with the account's first access token. */
  wire?: {
    readonly drive: StartupDeps['drive'];
    readonly sent: readonly unknown[];
    readonly token: string;
    inFlight(): number;
  };
}

export async function createDevice(drive: FakeDrive, options: DeviceOptions = {}) {
  const account = options.account ?? PERSON;
  const { attachmentDrive } = options;
  const storage = createMemoryStorage();
  const login = createFakeLoginPort();
  const accessToken = options.wire?.token ?? FAKE_REFRESH_ANSWER.accessToken;
  const answer = { ...FAKE_REFRESH_ANSWER, ...account, accessToken };
  login.answerRefresh({ status: 200, body: answer });
  const disk = createDeviceDisk();
  let life: Life = { dead: true, die: () => undefined };
  let driveToken: DriveToken = () => Promise.resolve(null);
  const net = createDeviceNet(
    drive,
    () => life,
    () => ({ token: driveToken, online: () => login.isOnline() }),
  );
  let database: Database;
  let queryClient: QueryClient = newQueryClient();
  let memory: MemoryClient;
  let image: Uint8Array | undefined;
  let connected = false;

  /** A new tab on the stored data: the first one comes back from Google, later ones do not. */
  async function start(first: boolean) {
    memory = await createMemoryClient(image);
    let started: Database | null = null;
    const own: Life = {
      dead: false,
      die: () => {
        if (own.dead) return;
        own.dead = true;
        image = memory.exportImage();
        started?.sync.stop();
        started?.session.stop();
        started?.tracker.stop();
        queryClient.clear();
      },
    };
    life = own;
    connected = false;
    const result = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient: () => Promise.resolve(disk.wrap(memory, own)),
      requestPersistence: () => Promise.resolve(),
      storage,
      login,
      drive:
        options.wire?.drive ??
        ((token) => {
          driveToken = token;
          return Promise.resolve(net);
        }),
      ...(attachmentDrive && { attachmentDrive: () => Promise.resolve(attachmentDrive) }),
    });
    if (result.kind !== 'ready') throw new Error(`database did not start: ${result.kind}`);
    started = database = result.database;
    queryClient = newQueryClient();
    await database.session.start(first ? 'ok' : null);
  }

  const device = {
    net,
    disk,
    login,
    get database() {
      return database;
    },
    get queryClient() {
      return queryClient;
    },
    get dead() {
      return life.dead;
    },
    status: (): SyncStatus => database.sync.getStatus(),
    /**
     * Straight to the Save Tracker, not through a TanStack mutation: it does not wait for the write
     * gate. A test about the gate must run a real hook with `device.queryClient`.
     */
    async save(key: string, statements: readonly Statement[]) {
      return database.tracker.write(key as SaveKey, statements);
    },
    query: <Row extends Record<string, string | number | null>>(sql: string) =>
      database.client.query<Row>(sql),
    /** Starts Sync, as the app does once it has its queries. */
    async connect() {
      database.sync.connect(queryClient);
      connected = true;
      await device.quiet();
    },
    /** Waits until no request is open and the status has stood still for a while. */
    async quiet() {
      let seen = '';
      let still = 0;
      for (let turn = 0; turn < 1500; turn += 1) {
        await tick();
        if (life.dead) return;
        const status = device.status();
        const traffic = options.wire ?? net;
        const now = `${String(traffic.sent.length)} ${JSON.stringify(status)}`;
        const busy =
          traffic.inFlight() > 0 ||
          (connected && (!status.ready || status.activity === 'uploading'));
        still = !busy && now === seen ? still + 1 : 0;
        seen = now;
        if (still >= 20) return;
      }
      throw new Error(`Sync did not become quiet: ${seen}`);
    },
    /** Looks at Drive now, as when the page is shown, and waits until it is done. */
    async check() {
      database.sync.checkNow();
      await device.quiet();
    },
    /** Closes the tab: nothing more is sent or written. */
    close() {
      life.die();
    },
    /** A Reload, or the start after a cut: the same stored data, Sync running again. */
    async restart(at: { connect?: boolean; signIn?: boolean } = {}) {
      life.die();
      // `signIn`: the new tab comes back from Google, as after a person signed in again.
      await start(at.signIn === true);
      if (at.connect !== false) await device.connect();
    },
  };

  await start(true);
  if (options.firstRun !== false) {
    await device.save('entry:first-run', firstRunSeed('CAD' as CurrencyCode));
  }
  if (options.seed) await device.save('entry:seed', options.seed);
  if (options.connect !== false) await device.connect();
  return device;
}

export type Device = Awaited<ReturnType<typeof createDevice>>;

/** Unlike in Google Drive, Devices of different accounts share the same files here. */
export function createWorld() {
  let drive = createFakeDrive();
  const devices: Device[] = [];
  return {
    /** A new, empty one after each `end`. */
    get drive() {
      return drive;
    },
    async device(options?: DeviceOptions) {
      const made = await createDevice(drive, options);
      devices.push(made);
      return made;
    },
    /** Every live Device checks in turn, twice, so that each has what the others saved. */
    async settle() {
      for (let round = 0; round < 2; round += 1) {
        for (const each of devices) if (!each.dead) await each.check();
      }
    },
    end() {
      for (const each of devices) each.close();
      devices.length = 0;
      drive = createFakeDrive();
    },
  };
}

export type World = ReturnType<typeof createWorld>;
