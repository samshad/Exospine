import { Button } from '@/components/ui/button';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useRef, useState } from 'react';

import { UNIT_LABELS } from '@/shared/lib/repeat-texts';

import { stepLabel } from './period/period-texts';
import { PickListDialog } from './PickListDialog';
import { StepArrow } from './StepArrow';

const SELECT_YEAR_TEXT = 'Select Year';
const CLOSE_YEAR_PICKER_TEXT = 'Close year picker';

interface YearStepperProps {
  year: number;
  /** The first and last year on offer; the arrows and the list stop at them. */
  from: number;
  to: number;
  onPick: (year: number) => void;
}

/** The year label (opens "Select Year", newest first) and the two arrows. Needs a TooltipProvider above it. */
export function YearStepper({ year, from, to, onPick }: YearStepperProps) {
  const [picking, setPicking] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const years = Array.from({ length: Math.max(0, to - from + 1) }, (_, at) => {
    const value = to - at;
    return { value, label: String(value) };
  });
  return (
    <div className="flex items-center gap-2">
      <Button
        ref={opener}
        type="button"
        variant="ghost"
        onClick={() => {
          setPicking(true);
        }}
      >
        {String(year)}
      </Button>
      <StepArrow
        label={stepLabel(-1, 'year')}
        disabled={year <= from}
        onClick={() => {
          onPick(year > to ? to : year - 1);
        }}
      >
        <ChevronLeftIcon />
      </StepArrow>
      <StepArrow
        label={stepLabel(1, 'year')}
        disabled={year >= to}
        onClick={() => {
          onPick(year < from ? from : year + 1);
        }}
      >
        <ChevronRightIcon />
      </StepArrow>
      <PickListDialog
        open={picking}
        title={SELECT_YEAR_TEXT}
        closeLabel={CLOSE_YEAR_PICKER_TEXT}
        listLabel={UNIT_LABELS.yearly}
        options={years}
        value={year}
        onOpenChange={setPicking}
        onPick={(picked) => {
          setPicking(false);
          onPick(picked);
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          opener.current?.focus();
        }}
      />
    </div>
  );
}
