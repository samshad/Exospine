import {
  canGoNextReportPeriod,
  canStepReportPeriod,
  type ReportPeriod,
  type ReportPeriodContext,
  reportPeriodLabel,
  resolveReportPeriod,
  type RollingPreset,
  stepReportPeriod,
} from '@/domain';

import { useDeviceToday } from '../use-device-today';
import { applyRange, type PeriodDialogsState, usePeriodDialogs } from './use-period-dialogs';

export interface PresetPeriodInput {
  readonly value: ReportPeriod;
  readonly onChange: (next: ReportPeriod) => void;
  /** `today` is read from the device clock here, so a rolling value follows midnight. */
  readonly ctx: Omit<ReportPeriodContext, 'today'>;
  readonly onCycleStartDay: (day: number) => Promise<unknown>;
}

/** What the preset period View shows and calls. */
export interface PresetPeriodState extends PeriodDialogsState {
  readonly label: string;
  readonly rolling: boolean;
  readonly thisCycle: boolean;
  readonly canStep: boolean;
  readonly canGoNext: boolean;
  readonly preset: RollingPreset | null;
  readonly onPreset: (preset: RollingPreset) => void;
  readonly onShift: (step: -1 | 1) => void;
}

/** The selector's state for a caller-owned `ReportPeriod`; nothing is stored here but the dialogs. */
export function usePresetPeriod({
  value,
  onChange,
  ctx,
  onCycleStartDay,
}: PresetPeriodInput): PresetPeriodState {
  const today = useDeviceToday();
  const dialogs = usePeriodDialogs({
    cycleStartDay: ctx.cycleStartDay,
    onCycleStartDay,
    onCyclePicked: () => undefined,
  });
  const now: ReportPeriodContext = { ...ctx, today, cycleStartDay: dialogs.cycleDay };
  const resolved = resolveReportPeriod(value, now);

  return {
    ...dialogs,
    label: reportPeriodLabel(value),
    rolling: value.kind === 'rolling',
    thisCycle: value.kind === 'rolling' && value.preset === 'this-cycle',
    canStep: canStepReportPeriod(value),
    canGoNext: canGoNextReportPeriod(value, now),
    preset: value.kind === 'rolling' ? value.preset : null,
    rangeFrom: resolved.from ?? today,
    rangeTo: resolved.to ?? today,
    onRange: (from, to) => {
      applyRange(from, to, (period) => {
        onChange({ kind: 'fixed', period });
      });
    },
    onPreset: (preset) => {
      onChange({ kind: 'rolling', preset });
    },
    onShift: (step) => {
      onChange(stepReportPeriod(value, step, now));
    },
  };
}
