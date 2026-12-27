import { ChartTable } from '@/components/domain/charts';

import type { FigureRow } from '../model/report-figures';
import { ReportFigureRows } from './ReportFigureRows';

/**
 * "By tax" and "By Book" (rule 17a): a table with the terms as column heads when `wide`, a row's
 * missing term an empty cell; labelled rows otherwise.
 */
export function TaxFigureTable({
  rows,
  columns,
  label,
  wide,
}: {
  rows: readonly FigureRow[];
  columns: readonly string[];
  label: string;
  wide: boolean;
}) {
  if (wide) {
    return (
      <ChartTable
        caption={label}
        columns={['', ...columns]}
        rows={rows.map((row) => ({
          key: row.key,
          cells: [
            row.label,
            ...columns.map((term) => {
              const figure = row.figures.find((f) => f.term === term);
              if (figure?.strong !== true) return figure?.value ?? '';
              return <span className="font-semibold">{figure.value}</span>;
            }),
          ],
        }))}
        // Typed names and huge amounts wrap; equal columns, so a long name never squeezes the amounts.
        className="table-fixed [&_tbody]:wrap-anywhere"
      />
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h3 className="text-sm font-medium">{label}</h3>
      <ReportFigureRows rows={rows} />
    </div>
  );
}
