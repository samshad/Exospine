import { cn } from 'cn';

import type { ChartTableRow } from './chart-types';

interface ChartTableProps {
  /** The table's name; a screen reader announces it first. */
  caption: string;
  /** The column headers; the first column heads the row headers. */
  columns: readonly string[];
  rows: readonly ChartTableRow[];
  className?: string;
}

/** A chart's table version: the same numbers as a real table, for keyboards and screen readers. */
export function ChartTable({ caption, columns, rows, className }: ChartTableProps) {
  return (
    <table className={cn('w-full border-collapse text-sm', className)}>
      <caption className="pb-1 text-start text-sm font-medium">{caption}</caption>
      <thead>
        <tr>
          {columns.map((column, index) => (
            <th
              key={column}
              scope="col"
              className={cn(
                'border-b py-1 font-medium',
                index === 0 ? 'text-start' : 'ps-3 text-end',
              )}
            >
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            {row.cells.map((cell, index) =>
              index === 0 ? (
                <th key={index} scope="row" className="py-1 text-start font-normal">
                  {cell}
                </th>
              ) : (
                <td key={index} className="py-1 ps-3 text-end tabular-nums">
                  {cell}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
