export const POOL_NAME = 'exospine';
export const POOL_DIRECTORY = '/exospine';

export interface PoolOptions {
  name: string;
  directory: string;
  preserveOnInitFailure: true;
  /** The runtime accepts this option; the bundled typings leave it out. */
  forceReinitIfPreviouslyFailed: boolean;
}

/**
 * Options for `installOpfsSAHPoolVfs`. `preserveOnInitFailure` stays `true` on
 * every attempt: without it, a failed install deletes the pool folder and the
 * whole database. Retries also ask to start over after the earlier failure.
 */
export function poolOptions({ retry }: { retry: boolean }): PoolOptions {
  return {
    name: POOL_NAME,
    directory: POOL_DIRECTORY,
    preserveOnInitFailure: true,
    forceReinitIfPreviouslyFailed: retry,
  };
}
