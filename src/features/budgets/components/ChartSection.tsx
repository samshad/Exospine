import type { ReactNode } from 'react';
import { useId } from 'react';

/**
 * The shell of a chart card: a heading, the chart, and the chart's table. The table sits under
 * the chart on narrow screens and is read by screen readers only from 928 px (plan §10 item 3).
 */
export function ChartSection({
  title,
  controls,
  table,
  children,
}: {
  title: string;
  controls?: ReactNode;
  table?: ReactNode;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-base font-semibold">
          {title}
        </h2>
        {controls}
      </div>
      {children}
      {table !== undefined && <ChartTableBox>{table}</ChartTableBox>}
    </section>
  );
}

/**
 * Holds a chart's table: under the chart below 928 px, sideways-scrolling inside its own box so many
 * columns never widen the page; screen-reader only from 928 px. The box is the sr-only element itself,
 * so it never becomes a hidden keyboard stop there (FC7).
 */
export function ChartTableBox({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto min-[928px]:sr-only">{children}</div>;
}
