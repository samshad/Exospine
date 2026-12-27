import { changesText } from './changes-text';

/**
 * "1 change not saved. Retrying…": what the save banner says, and what a dialog that covers the
 * banner says while its own change waits. `count` is `unsavedCount` of `useSaveState`.
 */
export function UnsavedLine({ count }: { count: number }) {
  return <p>{changesText(count)} not saved. Retrying…</p>;
}
