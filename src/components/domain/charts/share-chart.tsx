import type { ReactNode } from 'react';

import type { ShareChartProps } from './chart-types';
import { useClearOnLeave } from './roving-points';
import type { DrawnPart, ShareParts } from './use-share-parts';

interface ShareGroupProps extends Pick<ShareChartProps, 'name' | 'onActive'> {
  viewBox: string;
  className: string;
  /** A fixed CSS height; omitted, the height follows the view box. */
  height?: number;
  preserveAspectRatio?: 'none';
  children: ReactNode;
}

/** The named `<svg role="group">` of a share chart; the mouse or the focus leaving clears the highlight. */
export function ShareGroup({
  name,
  onActive,
  viewBox,
  className,
  height,
  preserveAspectRatio,
  children,
}: ShareGroupProps) {
  const clear = useClearOnLeave(onActive);
  return (
    <svg
      role="group"
      aria-label={name}
      viewBox={viewBox}
      className={className}
      height={height}
      preserveAspectRatio={preserveAspectRatio}
      {...clear}
    >
      {children}
    </svg>
  );
}

/** One focusable part: a `<g role="button">` whose first child is the shape that takes the focus ring. */
export function SharePart({
  parts,
  part,
  children,
}: {
  parts: ShareParts;
  part: DrawnPart;
  children: ReactNode;
}) {
  return (
    <g
      {...parts.point(part.index, part.slice.label)}
      className="cursor-pointer outline-none [&:focus-visible>:first-child]:stroke-foreground"
    >
      {children}
    </g>
  );
}
