import { setTimeout as realSleep } from 'node:timers/promises';

import { notifyManager, QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { dropQueryNotificationsAtFileEnd } from '../query-notifications';

// A query notification waits on a real `setTimeout(…, 0)`. One still waiting when a file ends can
// fire after jsdom is gone, and React then throws "window is not defined".

const client = new QueryClient();
let hooksEnded = false;
let ranAfterHooks = false;

/** Subscribes as `useQuery` does. */
function subscribe(listener: () => void) {
  const observer = new QueryObserver(client, { queryKey: ['notified'], enabled: false });
  return observer.subscribe(notifyManager.batchCalls(listener));
}

// The cleanup that `beforeAll` returns runs after every `afterAll`, those of `setup.ts` too.
beforeAll(() => async () => {
  hooksEnded = true;
  await realSleep(50);
  expect(ranAfterHooks, 'a query notification ran after the last hook').toBe(false);
});

// This file's `afterAll` runs before those of `setup.ts`, so no timer can fire in between.
afterAll(() => {
  // The `describe` below leaves delivery dropped; without this the check above could not fail.
  notifyManager.setNotifyFunction((callback) => {
    callback();
  });
  const unsubscribe = subscribe(() => {
    ranAfterHooks = hooksEnded;
  });
  client.setQueryData(['notified'], 'last');
  // As an unmount does: what is already queued still runs.
  unsubscribe();
});

async function expectDeliveryOnATimer(value: string) {
  let delivered = false;
  const unsubscribe = subscribe(() => {
    delivered = true;
  });
  client.setQueryData(['notified'], value);
  expect(delivered).toBe(false);
  await realSleep(50);
  expect(delivered).toBe(true);
  unsubscribe();
}

it('delivers a query notification on a timer inside a test, as the app does', async () => {
  await expectDeliveryOnATimer('first');
});

describe('in a module instance that an earlier file left dropping', () => {
  // As the next file's run of `setup.ts` finds it, and does.
  notifyManager.setNotifyFunction(() => undefined);
  dropQueryNotificationsAtFileEnd();

  it('delivers query notifications again', async () => {
    await expectDeliveryOnATimer('next file');
  });
});
