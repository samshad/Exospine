import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ALL_TIME_TEXT, isSteppablePeriodKind } from '@/domain';
import { MONTH_TEXT, YEAR_TEXT } from '@/shared/lib/common-texts';
import { ChevronLeftIcon, ChevronRightIcon, SettingsIcon } from 'lucide-react';

import { StepArrow } from '../StepArrow';
import { PeriodDialogs } from './PeriodDialogs';
import { CUSTOM_PERIOD_TEXT, CYCLE_SETTINGS_TEXT, CYCLE_TEXT, stepLabel } from './period-texts';
import type { PeriodPickerState, PickerTabKind } from './use-period-picker';

// Not exported: the tab labels stay in this one record, as the old period bar's were.
const PERIOD_TABS: readonly { kind: PickerTabKind; label: string }[] = [
  { kind: 'month', label: MONTH_TEXT },
  { kind: 'year', label: YEAR_TEXT },
  { kind: 'all-time', label: ALL_TIME_TEXT },
  { kind: 'cycle', label: CYCLE_TEXT },
  { kind: 'custom', label: CUSTOM_PERIOD_TEXT },
];

/**
 * Month, Year, All time, Cycle or Custom, with arrows to step one Month, Year or Cycle, the Cycle
 * dialog behind "Cycle settings" and the date-range dialog behind Custom.
 */
export function PeriodPicker({ picker }: { picker: PeriodPickerState }) {
  const { kind } = picker;
  const stepping = isSteppablePeriodKind(kind);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Tabs
        value={kind}
        onValueChange={(value) => {
          const next = PERIOD_TABS.find((item) => item.kind === value);
          if (next !== undefined) picker.onKind(next.kind);
        }}
      >
        <TabsList className="flex-wrap group-data-[orientation=horizontal]/tabs:h-auto">
          {PERIOD_TABS.map((item) => (
            <TabsTrigger key={item.kind} value={item.kind}>
              {item.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div className="flex items-center gap-2">
        {stepping && (
          <StepArrow
            label={stepLabel(-1, kind)}
            onClick={() => {
              picker.onShift(-1);
            }}
          >
            <ChevronLeftIcon />
          </StepArrow>
        )}
        {kind === 'custom' ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              picker.onRangeOpen(true);
            }}
          >
            {picker.label}
          </Button>
        ) : (
          <span className="min-w-20 text-center text-sm font-medium">{picker.label}</span>
        )}
        {stepping && (
          <StepArrow
            label={stepLabel(1, kind)}
            disabled={!picker.canGoNext}
            onClick={() => {
              picker.onShift(1);
            }}
          >
            <ChevronRightIcon />
          </StepArrow>
        )}
        {kind === 'cycle' && (
          <StepArrow
            label={CYCLE_SETTINGS_TEXT}
            onClick={() => {
              picker.onCycleOpen(true);
            }}
          >
            <SettingsIcon />
          </StepArrow>
        )}
      </div>
      <PeriodDialogs picker={picker} />
    </div>
  );
}
