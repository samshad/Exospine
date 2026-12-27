import { type FocusEvent, type KeyboardEvent, type PointerEvent, useRef } from 'react';

import { nextSegmentIndex } from '@/shared/lib/segment-keys';

export type RovingMove = { kind: 'focus'; index: number } | { kind: 'select' } | { kind: 'clear' };

/**
 * What a key does on a chart point. `points` holds the indexes that can take focus, in order;
 * arrows wrap and Home/End jump (the segment-key rule). Null for a key a chart ignores.
 */
export function rovingMove(
  key: string,
  current: number,
  points: readonly number[],
): RovingMove | null {
  const at = points.indexOf(current);
  if (at < 0) return null;
  if (key === 'Enter' || key === ' ') return { kind: 'select' };
  if (key === 'Escape') return { kind: 'clear' };
  const next = nextSegmentIndex(key, at, points.length);
  const index = next === null ? undefined : points[next];
  return index === undefined ? null : { kind: 'focus', index };
}

/** The props of one focusable chart point (a `<g role="button">`). */
export interface ChartPointProps {
  ref: (node: SVGGElement | null) => void;
  role: 'button';
  'aria-label': string;
  'aria-pressed': boolean;
  tabIndex: 0 | -1;
  onFocus: () => void;
  onClick: () => void;
  onPointerMove: (event: PointerEvent<SVGGElement>) => void;
  onKeyDown: (event: KeyboardEvent<SVGGElement>) => void;
}

/**
 * The props of a chart's `<svg>` that clear the highlight when the mouse, a pen or the focus leaves
 * the chart. The focus moving from one point to the next keeps it, and so does a finger. A tapped point
 * also stays when the page scrolls away under a mouse that only rests: the mouse must move here first.
 */
export function useClearOnLeave(onActive: (index: null) => void) {
  const tapped = useRef(false);
  const onPointer = (event: PointerEvent<SVGSVGElement>) => {
    tapped.current = event.pointerType === 'touch';
  };
  return {
    onPointerDown: onPointer,
    onPointerMove: onPointer,
    onPointerLeave: (event: PointerEvent<SVGSVGElement>) => {
      if (event.pointerType !== 'touch' && !tapped.current) onActive(null);
    },
    onBlur: (event: FocusEvent<SVGSVGElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget)) onActive(null);
    },
  };
}

/**
 * The one roving-tabindex wiring of every chart's points: `points` are the indexes that take focus,
 * in order; the tab stop is the active one, else the first. Hover, focus, tap, Enter and Space call
 * `onActive(index)`; Escape calls it with null. Returns the props for the point at `index`.
 * With `select`, only tap, click, Enter and Space call `select.onSelect(index)` and Escape
 * `select.onSelect(null)`: hover and focus then only highlight (`onActive`), so moving the mouse never
 * opens anything, and `aria-pressed` marks the open point (`select.index`), not the highlighted one.
 */
export function useChartPoints(
  points: readonly number[],
  activeIndex: number | null,
  onActive: (index: number | null) => void,
  select?: { index: number | null; onSelect: (index: number | null) => void },
): (index: number, label: string) => ChartPointProps {
  const nodes = useRef(new Map<number, SVGGElement>());
  const tabStop =
    activeIndex !== null && points.includes(activeIndex) ? activeIndex : (points[0] ?? -1);
  const pressed = select === undefined ? activeIndex : select.index;
  const onSelect = select?.onSelect;
  return (index, label) => ({
    ref: (node) => {
      if (node) nodes.current.set(index, node);
      else nodes.current.delete(index);
    },
    role: 'button',
    'aria-label': label,
    'aria-pressed': index === pressed,
    tabIndex: index === tabStop ? 0 : -1,
    onFocus: () => {
      onActive(index);
    },
    onClick: () => {
      (onSelect ?? onActive)(index);
    },
    // A move, not an enter: a page that scrolls under a resting mouse must not light another point.
    onPointerMove: (event) => {
      if (event.pointerType !== 'touch' && index !== activeIndex) onActive(index);
    },
    onKeyDown: (event) => {
      const move = rovingMove(event.key, index, points);
      if (move === null) return;
      event.preventDefault();
      if (move.kind === 'focus') nodes.current.get(move.index)?.focus();
      else if (move.kind === 'select') (onSelect ?? onActive)(index);
      else {
        onActive(null);
        onSelect?.(null);
      }
    },
  });
}
