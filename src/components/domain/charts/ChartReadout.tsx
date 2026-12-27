import type { ChartReadoutValue } from './chart-types';

/**
 * Keeps an amount or a date on one line: a space beside a digit does not break, except at the dash
 * of a range.
 */
const whole = (text: string) => text.replace(/(?<=\d) (?!\u2013)|(?<!\u2013) (?=\d)/gu, '\u00a0');

/**
 * One steady line above a chart: "title · label value · label value". Its height is kept (two lines
 * at 320 px) so nothing moves when the highlighted point changes; a longer name wraps. It is hidden
 * from screen readers because each point's accessible name and the table already carry the value.
 */
export function ChartReadout({ readout }: { readout: ChartReadoutValue | null }) {
  const text =
    readout === null
      ? ''
      : [
          whole(readout.title),
          ...readout.lines.map((line) => `${whole(line.label)} ${whole(line.value)}`),
        ].join(' · ');
  return (
    <p
      aria-hidden="true"
      className="min-h-10 text-sm wrap-anywhere text-muted-foreground tabular-nums"
    >
      {text}
    </p>
  );
}
