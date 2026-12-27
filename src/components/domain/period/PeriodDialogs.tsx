import { DateRangeDialog } from '../entry-filter/DateRangeDialog';
import { CycleDialog } from './CycleDialog';
import type { PeriodDialogsState } from './use-period-dialogs';

/** The Cycle dialog and the (required) date-range dialog a period picker opens. */
export function PeriodDialogs({ picker }: { picker: PeriodDialogsState }) {
  return (
    <>
      <CycleDialog
        open={picker.cycleOpen}
        day={picker.cycleDay}
        onOpenChange={picker.onCycleOpen}
        onPick={picker.onCycleDay}
      />
      <DateRangeDialog
        required
        open={picker.rangeOpen}
        from={picker.rangeFrom}
        to={picker.rangeTo}
        onOpenChange={picker.onRangeOpen}
        onApply={picker.onRange}
      />
    </>
  );
}
