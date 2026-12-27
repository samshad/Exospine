import type { ReactNode } from 'react';

interface ToolbarSlotProps {
  /** The search / side / sort rows. */
  children: ReactNode;
  /** When set (a selection exists), it takes the toolbar's place at the same height. */
  replacement?: ReactNode;
}

/**
 * One slot that shows either the toolbar or its replacement (D26). The toolbar always sets the
 * slot's height (hidden, not removed, while replaced), and the replacement is laid over it, so
 * nothing below ever moves. A replacement taller than the toolbar (a very narrow screen) scrolls
 * inside the slot. The hidden toolbar is inert, so focus and screen readers skip it.
 */
export function ToolbarSlot({ children, replacement = null }: ToolbarSlotProps) {
  const replaced = replacement !== null;
  return (
    <div className="relative">
      <div
        data-slot="toolbar"
        className={replaced ? 'invisible grid content-start gap-3' : 'grid content-start gap-3'}
        inert={replaced}
        aria-hidden={replaced ? true : undefined}
      >
        {children}
      </div>
      {replaced ? (
        <div data-slot="toolbar-replacement" className="absolute inset-0 overflow-y-auto">
          {replacement}
        </div>
      ) : null}
    </div>
  );
}
