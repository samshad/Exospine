/**
 * The two doors of one Device, both breakable: its own way to the shared fake Drive and its own
 * database client. A Device that is cut is dead: every later request and query never answers.
 */
import { err } from '@/domain/result';

import type { DbClient, Statement } from '../../client/db-client';
import type { DrivePort, DriveResult, DriveToken } from '../../sync/drive-port';
import type { FakeDrive, FakeDriveOp } from '../../testing/fake-drive';
import { createHolds } from '../../testing/holds';

export const never = <T>() => new Promise<T>(() => undefined);

/** `done`: the step happens, then its answer is lost. `skip`: matching steps to let pass first. */
export interface StepOptions {
  done?: boolean;
  skip?: number;
}

/** One request this Device made. `name` is the file's name, for every op but `list`. */
export interface SentRequest {
  readonly op: FakeDriveOp;
  readonly name?: string;
}

export interface Life {
  dead: boolean;
  /** Stops the Device and keeps its stored bytes, as a closed or crashed tab. */
  die: () => void;
}

/** Read through a call: it changes while a request is under way. */
const isDead = (life: Life) => life.dead;

export interface DeviceNet extends DrivePort {
  /** Every request of this Device, in order, over all its starts. */
  readonly sent: readonly SentRequest[];
  /** Requests sent and not yet answered. */
  inFlight(): number;
  /** The Device dies at its next request of `op`: before it, or after with `done`. */
  cutAt(op: FakeDriveOp, at?: StepOptions): void;
  /** One request of `op` of this Device alone is answered `failed` and changes nothing. */
  failAt(op: FakeDriveOp, at?: { skip?: number }): void;
  /** Keeps back this Device's requests of `op` made from now on, until the returned function runs. */
  hold(op: FakeDriveOp): () => void;
  /** True once the fault of `failAt` was given. */
  failed(): boolean;
  /** Only this Device is offline; `FakeDrive.goOffline` cuts off every one. */
  setOffline(value: boolean): void;
}

/** `signedIn` gives the token asked for before each request; `online` tells why there is none. */
export interface DeviceLogin {
  token: DriveToken;
  online: () => boolean;
}

export function createDeviceNet(
  drive: FakeDrive,
  life: () => Life,
  login: () => DeviceLogin,
): DeviceNet {
  const sent: SentRequest[] = [];
  let offline = false;
  let open = 0;
  let cut: { op: FakeDriveOp; skip: number; done: boolean } | null = null;
  let fail: { op: FakeDriveOp; skip: number } | null = null;
  let gave = false;
  const holds = createHolds<FakeDriveOp>();
  const nameOf = (id: string) => drive.files().find((file) => file.id === id)?.name ?? id;

  async function pass<T>(request: SentRequest, work: () => Promise<DriveResult<T>>) {
    const own = life();
    if (own.dead) return never<DriveResult<T>>();
    // As the real client (plan §6): no request without a token.
    const { token, online } = login();
    const held = await token();
    if (isDead(own)) return never<DriveResult<T>>();
    if (held === null)
      return err({ fault: online() ? ('signed-out' as const) : ('offline' as const) });
    sent.push(request);
    if (cut?.op === request.op) {
      if (cut.skip > 0) cut.skip -= 1;
      else {
        const { done } = cut;
        cut = null;
        if (done) await work();
        own.die();
        return never<DriveResult<T>>();
      }
    }
    if (fail?.op === request.op) {
      if (fail.skip > 0) fail.skip -= 1;
      else {
        fail = null;
        gave = true;
        return err({ fault: 'failed' as const });
      }
    }
    if (offline) return err({ fault: 'offline' as const });
    open += 1;
    await holds.wait(request.op);
    const answer = await work();
    open -= 1;
    return isDead(own) ? never<DriveResult<T>>() : answer;
  }

  return {
    sent,
    inFlight: () => open,
    cutAt(op, { done = false, skip = 0 } = {}) {
      cut = { op, skip, done };
    },
    failAt(op, { skip = 0 } = {}) {
      fail = { op, skip };
    },
    failed: () => gave,
    hold: holds.hold,
    setOffline(value) {
      offline = value;
    },
    list: () => pass({ op: 'list' }, () => drive.list()),
    download: (id) => pass({ op: 'download', name: nameOf(id) }, () => drive.download(id)),
    create: (name, properties, text) =>
      pass({ op: 'create', name }, () => drive.create(name, properties, text)),
    update: (id, properties, text) =>
      pass({ op: 'update', name: nameOf(id) }, () => drive.update(id, properties, text)),
    remove: (id) => pass({ op: 'remove', name: nameOf(id) }, () => drive.remove(id)),
  };
}

/** `matching`: only a write with a statement whose SQL matches counts as the step. */
export interface WriteStep extends StepOptions {
  matching?: RegExp;
}

export interface DeviceDisk {
  /** One write is refused (nothing stored), or with `done` stored and its answer lost. */
  failWrite(at?: WriteStep): void;
  /** Every write that matches is refused, until the returned function runs. */
  refuseWrites(matching: RegExp): () => void;
  /**
   * `work` runs once, just before the next write that matches: as something that lands between a
   * merge's read and its write. It gets the database itself, past the Save Tracker.
   */
  meanwhile(matching: RegExp, work: (client: DbClient) => Promise<void>): void;
  /** True once the work of `meanwhile` has run. */
  happened(): boolean;
  /** The Device dies at a write: before it, or after with `done`. A cut `save` never answers. */
  cutAtWrite(at?: WriteStep): void;
  /** How many writes this Device has asked for, over all its starts. */
  writes(): number;
  wrap(client: DbClient, life: Life): DbClient;
}

export function createDeviceDisk(): DeviceDisk {
  let planned: (Required<StepOptions> & { matching?: RegExp; cut: boolean }) | null = null;
  const plan = ({ done = false, skip = 0, matching }: WriteStep, cut: boolean) => {
    planned = matching ? { done, skip, cut, matching } : { done, skip, cut };
  };
  let refused: RegExp | null = null;
  let between: { matching: RegExp; work: (client: DbClient) => Promise<void> } | null = null;
  let ran = false;
  let asked = 0;
  const touches = (statements: readonly Statement[], matching: RegExp) =>
    statements.some(({ sql }) => matching.test(sql));
  const hits = (statements: readonly Statement[]) =>
    planned !== null && (!planned.matching || touches(statements, planned.matching));

  return {
    meanwhile(matching, work) {
      between = { matching, work };
      ran = false;
    },
    refuseWrites(matching) {
      refused = matching;
      return () => {
        refused = null;
      };
    },
    happened: () => ran,
    writes: () => asked,
    failWrite: (at = {}) => {
      plan(at, false);
    },
    cutAtWrite: (at = {}) => {
      plan(at, true);
    },
    wrap: (client, life) => ({
      query: (sql, params) => (life.dead ? never() : client.query(sql, params)),
      close: () => client.close(),
      async transaction(statements, options) {
        if (life.dead) return never<undefined>();
        asked += 1;
        if (refused && touches(statements, refused)) throw new Error('write refused (test)');
        if (between && touches(statements, between.matching)) {
          const { work } = between;
          between = null;
          await work(client);
          ran = true;
        }
        const step = hits(statements) ? planned : null;
        if (!step) return client.transaction(statements, options);
        if (step.skip > 0) {
          step.skip -= 1;
          return client.transaction(statements, options);
        }
        planned = null;
        if (step.done) await client.transaction(statements, options);
        if (!step.cut) throw new Error('write failed (test)');
        life.die();
        return never<undefined>();
      },
    }),
  };
}
