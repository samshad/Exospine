import type { UseQueryResult } from '@tanstack/react-query';

export type LoadStatus = 'loading' | 'ready' | 'error';

export interface QueryFlags {
  readonly isError: boolean;
  readonly isSuccess: boolean;
}

/** One status for several queries: any failure is an error, all done is ready. */
export function foldQueryStatus(queries: readonly QueryFlags[]): LoadStatus {
  if (queries.some((query) => query.isError)) return 'error';
  return queries.every((query) => query.isSuccess) ? 'ready' : 'loading';
}

export interface RefetchableQuery extends QueryFlags {
  readonly refetch: () => Promise<unknown>;
}

/** Reads again each query that failed. */
export function retryFailed(queries: readonly RefetchableQuery[]): void {
  for (const query of queries) if (query.isError) void query.refetch();
}

export interface LoadState {
  readonly status: LoadStatus;
  readonly retry: () => void;
}

/** The status of several queries and the Retry that reads the failed ones again; what a page's data carries. */
export function loadState(queries: readonly RefetchableQuery[]): LoadState {
  return {
    status: foldQueryStatus(queries),
    retry: () => {
      retryFailed(queries);
    },
  };
}

export type LookupRead<T> =
  { status: 'loading' } | { status: 'error'; retry: () => void } | { status: 'read'; data: T };

/** What a page that finds one record by its address shows: loading, error, not found, or the record under `Key`. */
export type Lookup<Key extends string, T> =
  | Exclude<LookupRead<T>, { status: 'read' }>
  | { status: 'not-found' }
  | ({ status: 'found' } & Record<Key, T>);

/** What a one-record lookup shows while its query reads: loading, or the error with Retry; "read" carries the data. */
export function readLookup<T>(query: UseQueryResult<T>): LookupRead<T> {
  if (query.isError) {
    return {
      status: 'error',
      retry: () => {
        retryFailed([query]);
      },
    };
  }
  return query.isSuccess ? { status: 'read', data: query.data } : { status: 'loading' };
}
