/**
 * What the fake Drive of the browser tests holds: one store for every Device of a test. It keeps
 * no HTTP: `drive-http.ts` speaks that.
 */

export interface StoredFile {
  id: string;
  name: string;
  properties: Record<string, string>;
  appProperties: Record<string, string>;
  text: string;
  headRevisionId: string;
  createdTime: string;
}

export interface FileMetadata {
  name?: string;
  parents?: string[];
  properties?: Record<string, string | null>;
  appProperties?: Record<string, string | null>;
}

export type DriveOp = 'list' | 'download' | 'create' | 'update' | 'delete';

export interface PlannedFault {
  op: DriveOp;
  status: 401 | 403 | 404 | 429 | 500 | 503;
  /** The `reason` of a 403, as Drive names it. */
  reason?: string;
}

/** As Drive does: a property sent as null is removed, one not named stays. */
function patched(
  old: Record<string, string>,
  change: Record<string, string | null> | undefined,
): Record<string, string> {
  const entries = Object.entries({ ...old, ...change });
  return Object.fromEntries(
    entries.filter((entry): entry is [string, string] => entry[1] !== null),
  );
}

export interface Hold {
  /** Settles when the request has arrived and its answer is kept back. */
  reached: Promise<void>;
  release: () => void;
}

interface PlannedHold {
  matches: (op: DriveOp, name: string) => boolean;
  arrived: () => void;
  gate: Promise<void>;
}

export class DriveStore {
  readonly files = new Map<string, StoredFile>();
  /** One line per request answered: the operation, the status and the file's name. */
  readonly log: string[] = [];
  /** Tokens answered 401 once: they stay refused. */
  readonly refused = new Set<string>();
  private faults: PlannedFault[] = [];
  private made = 0;
  private holds: PlannedHold[] = [];

  /** The next request that matches is applied, and answered only after `release`. */
  holdNext(matches: PlannedHold['matches']): Hold {
    let release!: () => void;
    let arrived!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    const reached = new Promise<void>((done) => (arrived = done));
    this.holds.push({ matches, arrived, gate });
    return { reached, release };
  }

  async passHold(op: DriveOp, name: string): Promise<void> {
    const at = this.holds.findIndex((hold) => hold.matches(op, name));
    const [hold] = at < 0 ? [] : this.holds.splice(at, 1);
    hold?.arrived();
    await hold?.gate;
  }

  /**
   * The next request of this kind is answered with the fault. It changes nothing, but for a 404
   * on an update, which removes the file, and a 401, after which the token stays refused.
   */
  failNext(fault: PlannedFault): void {
    this.faults.push(fault);
  }

  clearFaults(): void {
    this.faults = [];
  }

  takeFault(op: DriveOp): PlannedFault | undefined {
    const at = this.faults.findIndex((fault) => fault.op === op);
    return at < 0 ? undefined : this.faults.splice(at, 1)[0];
  }

  create(metadata: FileMetadata, text: string): StoredFile {
    this.made += 1;
    const id = `file-${String(this.made)}`;
    const file: StoredFile = {
      id,
      name: metadata.name ?? 'Untitled',
      properties: patched({}, metadata.properties),
      appProperties: patched({}, metadata.appProperties),
      text,
      headRevisionId: `rev-${String(this.made)}-1`,
      createdTime: new Date(Date.UTC(2026, 0, 1) + this.made).toISOString(),
    };
    this.files.set(id, file);
    return file;
  }

  update(id: string, metadata: FileMetadata, text: string | null): StoredFile | null {
    const file = this.files.get(id);
    if (file === undefined) return null;
    this.made += 1;
    file.name = metadata.name ?? file.name;
    file.properties = patched(file.properties, metadata.properties);
    file.appProperties = patched(file.appProperties, metadata.appProperties);
    if (text !== null) {
      file.text = text;
      file.headRevisionId = `rev-${String(this.made)}-${id}`;
    }
    return file;
  }

  names(): string[] {
    return [...this.files.values()].map((file) => file.name).sort();
  }

  named(start: string): StoredFile[] {
    return [...this.files.values()].filter((file) => file.name.startsWith(start));
  }
}
