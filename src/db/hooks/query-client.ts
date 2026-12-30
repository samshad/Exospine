import { MutationCache, QueryClient } from '@tanstack/react-query';

import { createWriteGate, isSyncAction, type WriteGate } from '../sync/write-gate';

const gates = new WeakMap<QueryClient, WriteGate>();

/** The gate of a client from `newQueryClient`, for Sync to merge behind. */
export const writeGateOf = (client: QueryClient): WriteGate | undefined => gates.get(client);

/**
 * The app's query client. The data is local, so reads and writes never wait for a connection; a
 * later network call (Drive sync) sets `networkMode: 'online'` itself. A mutation waits at the
 * write gate, before its `mutationFn` and so before the read its write is planned from.
 */
export function newQueryClient(): QueryClient {
  const gate = createWriteGate(() =>
    client.isMutating({ predicate: (one) => !isSyncAction(one.options.mutationKey) }),
  );
  const client: QueryClient = new QueryClient({
    mutationCache: new MutationCache({
      onMutate: (_variables, mutation) => gate.hold(mutation.options.mutationKey),
    }),
    defaultOptions: {
      queries: { retry: false, networkMode: 'always' },
      mutations: { networkMode: 'always' },
    },
  });
  gates.set(client, gate);
  return client;
}
