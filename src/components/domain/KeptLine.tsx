import type { KeptState } from '@/shared/lib/kept-state';
import { cn } from 'cn';
import { type Ref, useContext } from 'react';

import { RefusedNoteContext } from './refused-saves-context';
import { UnsavedLine } from './UnsavedLine';

/**
 * A dialog covers the save banner on a phone, so it says itself why its button is off. With a
 * `ref` the line can take the focus that the button loses.
 */
export function KeptLine({
  kept,
  unsavedCount,
  refusedKeys,
  ref,
  className,
}: KeptState & { ref?: Ref<HTMLDivElement>; className?: string }) {
  const refusedNote = useContext(RefusedNoteContext);
  return (
    <div
      ref={ref}
      role="status"
      {...(ref === undefined ? {} : { tabIndex: -1 })}
      // A landed write that is still checked counts no change, so the line empties. A browser drops
      // the focus of a hidden line on the page: one that holds it stays.
      className={cn('text-sm text-warning outline-none not-focus:empty:hidden', className)}
    >
      {kept && unsavedCount > 0 && <UnsavedLine count={unsavedCount} />}
      {!kept && refusedKeys !== undefined && refusedNote(refusedKeys)}
    </div>
  );
}
