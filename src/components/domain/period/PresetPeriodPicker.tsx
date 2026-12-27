import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  ROLLING_PRESETS,
  type ReportPeriod,
  type ReportPeriodContext,
  type RollingPreset,
  rollingPresetLabel,
} from '@/domain';
import { PERIOD_TEXT } from '@/shared/lib/common-texts';
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, SettingsIcon } from 'lucide-react';

import { StepArrow } from '../StepArrow';
import { PeriodDialogs } from './PeriodDialogs';
import {
  CUSTOM_PERIOD_TEXT,
  CYCLE_SETTINGS_TEXT,
  MOVES_WITH_CALENDAR_TEXT,
  NEXT_PERIOD_TEXT,
  PREVIOUS_PERIOD_TEXT,
} from './period-texts';
import { usePresetPeriod } from './use-preset-period';

const CUSTOM_VALUE = 'custom';

function isPreset(value: string): value is RollingPreset {
  return ROLLING_PRESETS.some((preset) => preset === value);
}

/**
 * One compact row for a report's period: Previous, a menu button naming the period (the eleven
 * presets and Custom), Next and, on This cycle, Cycle settings. A preset shows a hint while it
 * follows the calendar. The caller owns the value.
 */
export function PresetPeriodPicker({
  value,
  onChange,
  ctx,
  onCycleStartDay,
}: {
  value: ReportPeriod;
  onChange: (next: ReportPeriod) => void;
  ctx: Omit<ReportPeriodContext, 'today'>;
  onCycleStartDay: (day: number) => Promise<unknown>;
}) {
  const picker = usePresetPeriod({ value, onChange, ctx, onCycleStartDay });
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <StepArrow
          label={PREVIOUS_PERIOD_TEXT}
          disabled={!picker.canStep}
          onClick={() => {
            picker.onShift(-1);
          }}
        >
          <ChevronLeftIcon />
        </StepArrow>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-auto min-h-8 min-w-0 whitespace-normal"
              aria-label={`${PERIOD_TEXT}: ${picker.label}`}
            >
              <span className="min-w-0 break-words">{picker.label}</span>
              <ChevronDownIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuRadioGroup
              value={picker.preset ?? ''}
              onValueChange={(next) => {
                if (next === CUSTOM_VALUE) picker.onRangeOpen(true);
                else if (isPreset(next)) picker.onPreset(next);
              }}
            >
              {ROLLING_PRESETS.map((preset) => (
                <DropdownMenuRadioItem key={preset} value={preset}>
                  {rollingPresetLabel(preset)}
                </DropdownMenuRadioItem>
              ))}
              <DropdownMenuRadioItem value={CUSTOM_VALUE}>
                {CUSTOM_PERIOD_TEXT}
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <StepArrow
          label={NEXT_PERIOD_TEXT}
          disabled={!picker.canGoNext}
          onClick={() => {
            picker.onShift(1);
          }}
        >
          <ChevronRightIcon />
        </StepArrow>
        {picker.thisCycle && (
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
      {picker.rolling && (
        <p className="text-xs text-muted-foreground">{MOVES_WITH_CALENDAR_TEXT}</p>
      )}
      <PeriodDialogs picker={picker} />
    </div>
  );
}
