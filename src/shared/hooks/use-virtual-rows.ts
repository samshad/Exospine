// The ready-made `useVirtualizer` hook trips the React Compiler lint (it returns functions that
// cannot be memoized). This is the same wiring over the library's public `Virtualizer` class.
import {
  elementScroll,
  observeElementOffset,
  observeElementRect,
  Virtualizer,
  type VirtualizerOptions,
} from '@tanstack/react-virtual';
import { useLayoutEffect, useReducer, useState } from 'react';

type RowOptions = Pick<
  VirtualizerOptions<HTMLDivElement, HTMLDivElement>,
  'count' | 'estimateSize' | 'getScrollElement' | 'measureElement' | 'overscan'
>;

/**
 * A virtualizer for a vertical list inside a scroll element. Re-renders on every change; the
 * instance lives for the component's life and is cleaned up on unmount.
 */
export function useVirtualRows(options: RowOptions): Virtualizer<HTMLDivElement, HTMLDivElement> {
  'use no memo';
  const [, rerender] = useReducer((tick: number) => tick + 1, 0);
  const full = {
    ...options,
    observeElementRect,
    observeElementOffset,
    scrollToFn: elementScroll,
    onChange: rerender,
  };
  const [virtualizer] = useState(() => new Virtualizer<HTMLDivElement, HTMLDivElement>(full));
  virtualizer.setOptions(full);
  useLayoutEffect(() => virtualizer._didMount(), [virtualizer]);
  useLayoutEffect(() => {
    virtualizer._willUpdate();
  });
  return virtualizer;
}
