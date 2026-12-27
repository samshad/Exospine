import { CYCLE_START_DAYS } from '@/domain';

import { PickListDialog } from '../PickListDialog';
import { CYCLE_LIST_LABEL, CYCLE_TEXT, cycleDayText } from './period-texts';

const CYCLE_OPTIONS = CYCLE_START_DAYS.map((value) => ({ value, label: cycleDayText(value) }));

/** Pick the Cycle start day: a tap saves it at once and closes; Esc and the corner x change nothing. */
export function CycleDialog({
  open,
  day,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  day: number;
  onOpenChange: (open: boolean) => void;
  onPick: (day: number) => void;
}) {
  return (
    <PickListDialog
      open={open}
      title={CYCLE_TEXT}
      listLabel={CYCLE_LIST_LABEL}
      options={CYCLE_OPTIONS}
      value={day}
      onOpenChange={onOpenChange}
      onPick={onPick}
    />
  );
}
