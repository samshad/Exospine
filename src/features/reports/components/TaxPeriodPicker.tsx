import { DateRangeDialog } from '@/components/domain/entry-filter/DateRangeDialog';
import { YearStepper } from '@/components/domain/YearStepper';
import { Button } from '@/components/ui/button';
import { customPeriod, type Period } from '@/domain';
import { type Ref, useRef, useState } from 'react';

import type { PeriodTile, TaxReportPeriodData } from '../model/tax-report-data';
import { MONTHS_TEXT, QUARTERS_TEXT } from '../model/tax-report-texts';

const TILE_CLASS =
  'h-auto min-h-9 max-w-full min-w-0 flex-col gap-0.5 px-2 py-1.5 whitespace-normal wrap-anywhere aria-pressed:bg-accent aria-pressed:font-bold aria-pressed:text-accent-foreground';

const LINE_CLASS = 'min-h-4 text-xs text-muted-foreground';

function Tile({
  ref,
  tile,
  netLine = false,
  statusLine = false,
  onPick,
}: {
  ref?: Ref<HTMLButtonElement>;
  tile: PeriodTile;
  /** Keeps the line for a net, so a tile does not grow when its net is read. */
  netLine?: boolean;
  /** Keeps the line for a status, so a tile does not grow when it is read. */
  statusLine?: boolean;
  onPick: (period: Period) => void;
}) {
  return (
    <Button
      ref={ref}
      type="button"
      variant="outline"
      className={TILE_CLASS}
      aria-pressed={tile.pressed}
      aria-label={tile.name}
      onClick={() => {
        onPick(tile.period);
      }}
    >
      <span>{tile.label}</span>
      {(netLine || tile.line !== null) && <span className={LINE_CLASS}>{tile.line}</span>}
      {statusLine && <span className={LINE_CLASS}>{tile.status}</span>}
    </Button>
  );
}

interface TaxPeriodPickerProps {
  data: TaxReportPeriodData;
  /** False with Home in view, which has no status. */
  statusLines: boolean;
  onPeriod: (period: Period) => void;
  onYear: (year: number) => void;
}

/** The year and its arrows, the quarter and month tiles, the full year and custom dates. */
export function TaxPeriodPicker({ data, statusLines, onPeriod, onYear }: TaxPeriodPickerProps) {
  const [picking, setPicking] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const { chosen, year, years, quarters, months, fullYear, customRange } = data;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <YearStepper year={year} from={years.from} to={years.to} onPick={onYear} />
      <div
        role="group"
        aria-label={QUARTERS_TEXT}
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {quarters.map((tile, index) => (
          <Tile key={index} tile={tile} netLine statusLine={statusLines} onPick={onPeriod} />
        ))}
      </div>
      <div role="group" aria-label={MONTHS_TEXT} className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {months.map((tile, index) => (
          <Tile key={index} tile={tile} statusLine={statusLines} onPick={onPeriod} />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Tile tile={fullYear} statusLine={statusLines} onPick={onPeriod} />
        <Tile
          ref={opener}
          tile={customRange}
          onPick={() => {
            setPicking(true);
          }}
        />
      </div>
      <DateRangeDialog
        required
        open={picking}
        from={chosen.from}
        to={chosen.to}
        onOpenChange={setPicking}
        onApply={(from, to) => {
          const range = from === null || to === null ? null : customPeriod(from, to);
          if (range !== null) onPeriod(range);
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          opener.current?.focus();
        }}
      />
    </div>
  );
}
