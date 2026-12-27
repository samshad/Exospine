import { err, ok, type Result } from '@/domain';

export interface SupportEnv {
  hasWorker: boolean;
  hasOpfs: boolean;
  hasLocks: boolean;
  isSecureContext: boolean;
}

function browserEnv(): SupportEnv {
  return {
    hasWorker: typeof Worker !== 'undefined',
    hasOpfs:
      typeof navigator !== 'undefined' &&
      typeof (navigator.storage as StorageManager | undefined)?.getDirectory === 'function',
    hasLocks:
      typeof navigator !== 'undefined' &&
      typeof (navigator.locks as LockManager | undefined)?.request === 'function',
    isSecureContext: globalThis.isSecureContext,
  };
}

/** Can this browser run SQLite on the origin private file system in a Worker? */
export function checkStorageSupport(env: SupportEnv = browserEnv()): Promise<Result<true, string>> {
  if (!env.hasWorker) return Promise.resolve(err('This browser has no Web Workers.'));
  if (!env.isSecureContext) {
    return Promise.resolve(err('Storage needs a secure page (https or localhost).'));
  }
  if (!env.hasOpfs) {
    return Promise.resolve(err('This browser has no private file storage (OPFS).'));
  }
  if (!env.hasLocks) {
    return Promise.resolve(
      err('This browser has no Web Locks, so it cannot keep one tab in charge.'),
    );
  }
  return Promise.resolve(ok(true as const));
}
