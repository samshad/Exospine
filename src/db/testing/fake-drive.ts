/** The one fake of Drive, behind the same port as the real client. Tests only. */
import { err, ok } from '@/domain/result';

import type {
  DriveError,
  DriveFault,
  DriveFile,
  DrivePort,
  DriveProperties,
  DriveResult,
} from '../sync/drive-port';
import { createHolds } from './holds';

export type FakeDriveOp = keyof DrivePort;

export interface FakeStoredFile extends DriveFile {
  readonly text: string;
}

export interface FakeDrive extends DrivePort {
  /** One entry per request, in order; a list makes one per page. */
  readonly calls: readonly FakeDriveOp[];
  /** What Drive holds now, oldest first. */
  files(): readonly FakeStoredFile[];
  /** Puts a file there as another Device would. */
  seed(name: string, text: string, properties?: DriveProperties): DriveFile;
  /** One request of `op` fails and changes nothing, after `skip` more that work. */
  failNext(op: FakeDriveOp, fault: DriveFault, at?: { skip?: number; retryAfterMs?: number }): void;
  /** One request of `op` is done, but its answer never arrives: `offline`. */
  loseAnswer(op: FakeDriveOp, at?: { skip?: number }): void;
  /** Keeps back the requests of `op` made from now on, until the returned function runs. */
  hold(op: FakeDriveOp): () => void;
  /** Every request answers `offline` until `goOnline`. */
  goOffline(): void;
  goOnline(): void;
}

interface Planned {
  readonly op: FakeDriveOp;
  skip: number;
  readonly error: DriveError;
  readonly done: boolean;
}

export function createFakeDrive({ pageSize = 100 } = {}): FakeDrive {
  const stored = new Map<string, FakeStoredFile>();
  const calls: FakeDriveOp[] = [];
  const planned: Planned[] = [];
  const holds = createHolds<FakeDriveOp>();
  let online = true;
  let made = 0;
  let revisions = 0;

  const fileOf = (file: FakeStoredFile): DriveFile => ({
    id: file.id,
    name: file.name,
    revision: file.revision,
    createdTime: file.createdTime,
    size: file.size,
    properties: { ...file.properties },
  });

  /** One request: it waits while held, then works unless a fault was set for it. */
  async function request<T>(op: FakeDriveOp, work: () => DriveResult<T>): Promise<DriveResult<T>> {
    calls.push(op);
    await holds.wait(op);
    if (!online) return err({ fault: 'offline' });
    const at = planned.findIndex((plan) => plan.op === op);
    const plan = planned[at];
    if (!plan) return work();
    if (plan.skip > 0) {
      plan.skip -= 1;
      return work();
    }
    planned.splice(at, 1);
    if (plan.done) work();
    return err(plan.error);
  }

  function write(
    id: string,
    name: string,
    createdTime: string,
    properties: DriveProperties,
    text: string,
  ): DriveFile {
    revisions += 1;
    const revision = `revision-${String(revisions)}`;
    const size = new TextEncoder().encode(text).byteLength;
    const file = { id, name, createdTime, revision, size, properties: { ...properties }, text };
    stored.set(id, file);
    return fileOf(file);
  }

  function add(name: string, properties: DriveProperties, text: string): DriveFile {
    made += 1;
    // Each file is a millisecond later than the one before, so "created first" can be told apart.
    const seconds = String(Math.floor(made / 1000)).padStart(2, '0');
    const createdTime = `2026-01-01T00:00:${seconds}.${String(made % 1000).padStart(3, '0')}Z`;
    return write(`file-${String(made)}`, name, createdTime, properties, text);
  }

  return {
    calls,
    files: () => [...stored.values()],
    seed: (name, text, properties = {}) => add(name, properties, text),
    async list() {
      const found: DriveFile[] = [];
      for (let start = 0; ; start += pageSize) {
        const page = await request('list', () =>
          ok([...stored.values()].slice(start, start + pageSize).map(fileOf)),
        );
        if (!page.ok) return page;
        found.push(...page.value);
        if (start + pageSize >= stored.size) return ok(found);
      }
    },
    download: (id) =>
      request('download', () => {
        const file = stored.get(id);
        return file ? ok(file.text) : err({ fault: 'gone' });
      }),
    create: (name, properties, text) => request('create', () => ok(add(name, properties, text))),
    update: (id, properties, text) =>
      request('update', () => {
        const file = stored.get(id);
        if (!file) return err({ fault: 'gone' });
        const merged = { ...file.properties, ...properties };
        return ok(write(id, file.name, file.createdTime, merged, text));
      }),
    remove: (id) =>
      request('remove', () => {
        stored.delete(id);
        return ok(undefined);
      }),
    failNext(op, fault, { skip = 0, retryAfterMs } = {}) {
      const error = retryAfterMs === undefined ? { fault } : { fault, retryAfterMs };
      planned.push({ op, skip, error, done: false });
    },
    loseAnswer(op, { skip = 0 } = {}) {
      planned.push({ op, skip, error: { fault: 'offline' }, done: true });
    },
    hold: holds.hold,
    goOffline() {
      online = false;
    },
    goOnline() {
      online = true;
    },
  };
}

/** The `drive` of `StartupDeps` for a test that only has to start the app. */
export const openFakeDrive = (): Promise<FakeDrive> => Promise.resolve(createFakeDrive());
