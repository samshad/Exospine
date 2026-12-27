import { cn } from 'cn';
import type { ReactNode } from 'react';

import type { FigureRow } from '../model/report-figures';

/**
 * Rows of figures as a list: the label, then each figure as a term and its value in a grid that
 * fits as many columns as the width allows, so nothing runs past a phone's edge. Rows nest.
 */
export function ReportFigureRows({ rows }: { rows: readonly FigureRow[] }): ReactNode {
  return (
    <ul className="flex min-w-0 flex-col gap-3">
      {rows.map((row) => (
        <li key={row.key} className="flex min-w-0 flex-col gap-1 rounded-md border px-3 py-2">
          <p className="min-w-0 font-medium wrap-anywhere">{row.label}</p>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-x-4 gap-y-1">
            {row.figures.map((figure) => (
              <div key={figure.term} className="min-w-0">
                <dt className="min-w-0 text-xs wrap-anywhere text-muted-foreground">
                  {figure.term}
                </dt>
                <dd
                  className={cn(
                    'min-w-0 text-sm wrap-anywhere tabular-nums',
                    figure.strong === true ? 'font-semibold' : 'font-medium',
                  )}
                >
                  {figure.value}
                </dd>
              </div>
            ))}
          </dl>
          {row.children !== undefined && row.children.length > 0 && (
            <div className="ms-4 border-s ps-3">
              <ReportFigureRows rows={row.children} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
