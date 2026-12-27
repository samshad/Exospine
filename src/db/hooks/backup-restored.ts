import type { ReadClient } from '../client/db-client';

type Forget = (client: ReadClient) => void;

const forgetters: Forget[] = [];

/**
 * Registers what must be forgotten when a Restore replaces a database's data. Call it at module
 * level, next to the cache: a module that was never loaded holds nothing.
 */
export function onBackupRestored(forget: Forget): void {
  forgetters.push(forget);
}

export function backupRestored(client: ReadClient): void {
  for (const forget of forgetters) forget(client);
}
