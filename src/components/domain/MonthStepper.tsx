import { Button } from '@/components/ui/button';
import { type CivilDate, formatMonthYear, parseCivilDate } from '@/domain';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useState } from 'react';

import { stepLabel } from './period/period-texts';
import { StepArrow } from './StepArrow';

interface MonthStepperProps {
  month: CivilDate;
  onPrevious: () => void;
  onNext: () => void;
  /** The first day of the month the month input holds; not called for an empty or bad input. */
  onPickMonth: (month: CivilDate) => void;
}

/** The month label (opens a month picker) and the two arrows. Needs a TooltipProvider above it. */
export function MonthStepper({ month, onPrevious, onNext, onPickMonth }: MonthStepperProps) {
  const [picking, setPicking] = useState(false);
  const label = formatMonthYear(month);
  return (
    <div className="flex items-center gap-2">
      {picking ? (
        <input
          type="month"
          aria-label={label}
          defaultValue={month.slice(0, 7)}
          autoFocus
          className="h-9 rounded-md border bg-background px-2 text-sm"
          onChange={(event) => {
            const parsed = parseCivilDate(`${event.target.value}-01`);
            if (parsed.ok) onPickMonth(parsed.value);
            setPicking(false);
          }}
          onBlur={() => {
            setPicking(false);
          }}
        />
      ) : (
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setPicking(true);
          }}
        >
          {label}
        </Button>
      )}
      <StepArrow label={stepLabel(-1, 'month')} onClick={onPrevious}>
        <ChevronLeftIcon />
      </StepArrow>
      <StepArrow label={stepLabel(1, 'month')} onClick={onNext}>
        <ChevronRightIcon />
      </StepArrow>
    </div>
  );
}
