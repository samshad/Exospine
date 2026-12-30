/**
 * What follows a stored clear of this Device, for Clear This Device and for Erase All Data, which
 * may end with no screen open.
 */
import type { QueryClient } from '@tanstack/react-query';

import { browserKeyValueStore } from '../save/ports';
import type { SessionService } from '../session/session-state';
import { announceDeviceCleared } from './device-cleared';

export async function endCleared(parts: {
  readonly session: SessionService;
  readonly compact: () => Promise<void>;
  readonly queryClient: QueryClient;
  readonly onResetBookScope?: (() => void) | undefined;
}): Promise<void> {
  announceDeviceCleared(browserKeyValueStore());
  // Not waited for: signing out takes effect here at once. It does nothing if never signed in.
  void parts.session.signOut();
  parts.onResetBookScope?.();
  // Asked before the queries, so the worker runs it before anything new can be saved.
  void parts.compact();
  await parts.queryClient.resetQueries();
}
