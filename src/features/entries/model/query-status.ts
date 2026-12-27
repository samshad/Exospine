import type { LoadStatus } from '@/shared/lib/load-status';

/** The editor is ready only with a currency for the amount; loaded without one is an error. */
export function editorStatus(loaded: LoadStatus, hasCurrency: boolean): LoadStatus {
  return loaded === 'ready' && !hasCurrency ? 'error' : loaded;
}
