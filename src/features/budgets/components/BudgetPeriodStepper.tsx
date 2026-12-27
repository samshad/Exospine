import { StepArrow } from '@/components/domain';
import { NEXT_PERIOD_TEXT, PREVIOUS_PERIOD_TEXT } from '@/components/domain/period/period-texts';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';

import type { StepperModel } from '../model/budget-detail-data';

/** The sticky period bar: arrows, the period's range and whether it is the current or a past one. */
export function BudgetPeriodStepper({
  stepper,
  onStep,
}: {
  stepper: StepperModel;
  onStep: (delta: 1 | -1) => void;
}) {
  return (
    <div className="sticky top-0 z-10 flex min-h-11 items-center justify-between gap-2 border-b bg-background">
      <StepArrow
        label={PREVIOUS_PERIOD_TEXT}
        disabled={!stepper.canPrevious}
        onClick={() => {
          onStep(1);
        }}
      >
        <ChevronLeftIcon />
      </StepArrow>
      <p className="flex flex-col items-center text-center text-sm">
        <span className="font-medium">{stepper.range}</span>
        <span className="text-xs text-muted-foreground">{stepper.caption}</span>
      </p>
      <StepArrow
        label={NEXT_PERIOD_TEXT}
        disabled={!stepper.canNext}
        onClick={() => {
          onStep(-1);
        }}
      >
        <ChevronRightIcon />
      </StepArrow>
    </div>
  );
}
