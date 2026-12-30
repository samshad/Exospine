// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import type { DbClient } from '../client/db-client';
import { saveKeys } from '../save/save-keys';
import { startDatabase, type StartupResult } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import type { OwnershipState, TabOwnership } from '../tabs/tab-ownership';

const PREFERENCE = [{ sql: "INSERT INTO device_preferences (key, value) VALUES ('a', '1')" }];

/** An ownership whose yield request and state the test drives by hand. */
function drivenOwnership() {
  let handler: (() => Promise<void>) | null = null;
  let state: OwnershipState = 'active';
  const listeners = new Set<() => void>();
  const ownership: TabOwnership = {
    ...fixedOwnership(),
    onYieldRequested: (next) => {
      handler = next;
    },
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    ownership,
    yieldNow: () => handler?.() ?? Promise.resolve(),
    lose: () => {
      state = 'lost';
      for (const listener of listeners) listener();
    },
  };
}

async function started(
  ownership: TabOwnership,
  events: string[],
  control: { failing: boolean } = { failing: false },
) {
  const result: StartupResult = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership,
    openClient: async (): Promise<DbClient> => {
      const real = await createMemoryClient();
      return {
        query: real.query.bind(real),
        transaction: async (statements) => {
          if (control.failing) throw new Error('disk full');
          await real.transaction(statements);
          events.push('save');
        },
        close: async () => {
          events.push('close');
          await real.close();
        },
      };
    },
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error(`expected ready, got ${result.kind}`);
  return result.database;
}

describe('when another tab asks for the data', () => {
  it('saves what is waiting, stops writing, then closes the client', async () => {
    const events: string[] = [];
    const control = { failing: false };
    const driven = drivenOwnership();
    const database = await started(driven.ownership, events, control);
    events.length = 0;
    control.failing = true;
    await database.tracker.write(saveKeys.preference('a'), PREFERENCE);
    expect(database.tracker.getState().unsavedCount).toBe(1);
    control.failing = false;

    await driven.yieldNow();

    expect(events).toEqual(['save', 'close']);
    expect(database.tracker.getState().unsavedCount).toBe(0);
    expect(await database.tracker.write(saveKeys.preference('late'), PREFERENCE)).toEqual({
      saved: false,
      stopped: true,
    });
    expect(events).toEqual(['save', 'close']);
  });

  it('still closes when saves keep failing, leaving them counted as unsaved', async () => {
    const events: string[] = [];
    const driven = drivenOwnership();
    const control = { failing: false };
    const database = await started(driven.ownership, events, control);
    events.length = 0;
    control.failing = true;
    await database.tracker.write(saveKeys.preference('a'), PREFERENCE);

    await driven.yieldNow();

    expect(events).toEqual(['close']);
    expect(database.tracker.getState().unsavedCount).toBe(1);
  });

  it('stops all writes the moment ownership is lost', async () => {
    const driven = drivenOwnership();
    const database = await started(driven.ownership, []);

    driven.lose();

    expect(await database.tracker.write(saveKeys.preference('late'), PREFERENCE)).toEqual({
      saved: false,
      stopped: true,
    });
  });

  it('closes the client at once when ownership is lost', async () => {
    const events: string[] = [];
    const driven = drivenOwnership();
    const database = await started(driven.ownership, events);
    events.length = 0;
    await database.tracker.write(saveKeys.preference('a'), PREFERENCE);

    driven.lose();
    driven.lose();
    await vi.waitFor(() => {
      expect(events).toContain('close');
    });

    expect(events).toEqual(['save', 'close']);
  });
});
