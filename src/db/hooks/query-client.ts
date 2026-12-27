import { QueryClient } from '@tanstack/react-query';

/**
 * The app's query client. The data is local, so reads and writes never wait for a connection; a
 * later network call (Drive sync) sets `networkMode: 'online'` itself.
 */
export function newQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: 'always' },
      mutations: { networkMode: 'always' },
    },
  });
}
