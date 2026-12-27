import { notifyManager } from '@tanstack/react-query';
import { afterAll } from 'vitest';

/**
 * TanStack Query delivers its notifications on a plain `setTimeout(…, 0)`, and one queued before an
 * unmount still runs after it. If a test file ends first, it can fire after jsdom is torn down and
 * React throws "window is not defined". Once the last test has ended nothing is left to update, so
 * drop whatever still waits: the notify function is read when a notification runs, not when queued.
 */
export function dropQueryNotificationsAtFileEnd() {
  // Set on every run of the setup file, so a reused module instance starts delivering again.
  notifyManager.setNotifyFunction((callback) => {
    callback();
  });
  afterAll(() => {
    notifyManager.setNotifyFunction(() => undefined);
  });
}
