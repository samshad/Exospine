/** The one fake of Drive, behind the same port as the real client. Tests only. */
import { err, ok } from '@/domain/result';

import type { DriveFile, DrivePort, DriveProperties } from '../sync/drive-port';
import { createFakeRequests, type FakeControls } from './fake-requests';

export type FakeDriveOp = keyof DrivePort;

export interface FakeStoredFile extends DriveFile {
  readonly text: string;
}

export interface FakeDrive extends DrivePort, FakeControls<FakeDriveOp> {
  /** What Drive holds now, oldest first. A list makes one call per page. */
  files(): readonly FakeStoredFile[];
  /** Puts a file there as another Device would. */
  seed(name: string, text: string, properties?: DriveProperties): DriveFile;
}

export function createFakeDrive({ pageSize = 100 } = {}): FakeDrive {
  const stored = new Map<string, FakeStoredFile>();
  const { request, controls } = createFakeRequests<FakeDriveOp>();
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
    ...controls,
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
  };
}

/** The `drive` of `StartupDeps` for a test that only has to start the app. */
export const openFakeDrive = (): Promise<FakeDrive> => Promise.resolve(createFakeDrive());
