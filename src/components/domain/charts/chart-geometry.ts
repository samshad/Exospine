const FULL_TURN = Math.PI * 2;

/** A coordinate as path text, rounded so the path stays short and stable. */
function n(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

/** A point on a circle; angle 0 is 12 o'clock, growing clockwise. */
function onCircle(cx: number, cy: number, r: number, angle: number): string {
  return `${n(cx + r * Math.sin(angle))} ${n(cy - r * Math.cos(angle))}`;
}

/** An arc to `to` on a circle of radius `r`; `flags` is "large-arc sweep". */
function arcTo(r: number, flags: string, to: string): string {
  return `A ${n(r)} ${n(r)} 0 ${flags} ${to}`;
}

/** A whole circle as two half arcs, since one arc cannot start and end on the same point. */
function ring(cx: number, cy: number, r: number, start: number, sweepFlag: string): string {
  const here = onCircle(cx, cy, r, start);
  const far = onCircle(cx, cy, r, start + Math.PI);
  return `M ${here} ${arcTo(r, `1 ${sweepFlag}`, far)} ${arcTo(r, `1 ${sweepFlag}`, here)} Z`;
}

/**
 * The outline of a donut segment from `start` to `end` (radians, 0 at 12 o'clock, clockwise).
 * A segment that closes the circle is drawn as an outer and an inner ring (fill with `evenodd`).
 */
export function arcPath(
  cx: number,
  cy: number,
  outer: number,
  inner: number,
  start: number,
  end: number,
): string {
  const sweep = Math.min(Math.max(end - start, 0), FULL_TURN);
  if (sweep === 0) return '';
  if (sweep >= FULL_TURN - 1e-9) {
    return `${ring(cx, cy, outer, start, '1')} ${ring(cx, cy, inner, start, '0')}`;
  }
  const large = sweep > Math.PI ? '1' : '0';
  const stop = start + sweep;
  return [
    `M ${onCircle(cx, cy, outer, start)}`,
    arcTo(outer, `${large} 1`, onCircle(cx, cy, outer, stop)),
    `L ${onCircle(cx, cy, inner, stop)}`,
    arcTo(inner, `${large} 0`, onCircle(cx, cy, inner, start)),
    'Z',
  ].join(' ');
}

/** Maps a value in `domain` to a position in `range` (the range may run backwards, as a y axis does). */
export function linearScale(
  domain: readonly [number, number],
  range: readonly [number, number],
): (value: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  if (d0 === d1) return () => (r0 + r1) / 2;
  return (value) => r0 + ((value - d0) / (d1 - d0)) * (r1 - r0);
}

/** A step of 1, 2, 5 or 10 times a power of ten that is at least `raw`. */
function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * power;
}

/**
 * Round tick values covering `min` to `max`. The ticks fall on multiples of the step, so a range
 * across zero always holds the zero line. An empty or flat range still yields a usable axis.
 */
export function niceTicks(min: number, max: number, count = 5): number[] {
  let low = Math.min(min, max);
  let high = Math.max(min, max);
  if (low === high) {
    if (low === 0) high = 1;
    else if (low > 0) low = 0;
    else high = 0;
  }
  const step = niceStep((high - low) / Math.max(count - 1, 1));
  const first = Math.floor(low / step);
  const last = Math.ceil(high / step);
  const ticks: number[] = [];
  for (let i = first; i <= last; i += 1) ticks.push(i === 0 ? 0 : i * step);
  return ticks;
}

/**
 * An SVG path through the points. A null value breaks the line, so each run of values is its own
 * sub-path and nothing is drawn across a gap.
 */
export function polyline(
  values: readonly (number | null)[],
  x: (index: number) => number,
  y: (value: number) => number,
): string {
  const parts: string[] = [];
  let drawing = false;
  values.forEach((value, index) => {
    if (value === null) {
      drawing = false;
      return;
    }
    parts.push(`${drawing ? 'L' : 'M'} ${n(x(index))} ${n(y(value))}`);
    drawing = true;
  });
  return parts.join(' ');
}
