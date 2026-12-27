import {
  cycleOf,
  isCurrentOrLater,
  isWithin,
  formatPeriodLabel,
  type Period,
  type PeriodKind,
  periodOf,
  shiftPeriod,
} from '@/domain';
import { useSearchParams } from 'react-router';

import { useDeviceToday } from '../use-device-today';
import { periodFromParam, periodParam } from './period-param';
import { applyRange, type PeriodDialogsState, usePeriodDialogs } from './use-period-dialogs';

/** The five kinds the tab row offers; a Week or Quarter in the address is not one of them. */
export type PickerTabKind = Exclude<PeriodKind, 'week' | 'quarter'>;

function pickerTabKind(kind: PeriodKind): PickerTabKind | null {
  return kind === 'week' || kind === 'quarter' ? null : kind;
}

/** What the period picker View shows and calls; `usePeriodPicker` builds it once for every screen. */
export interface PeriodPickerState extends PeriodDialogsState {
  readonly period: Period;
  /** Always a `PickerTabKind` here; typed wider so `PeriodPicker.test.tsx` builds states unchanged. */
  readonly kind: PeriodKind;
  readonly label: string;
  /**
   * False on the current period and on All time: nothing later to step to. A past Custom range
   * gives true; the View shows no arrows on Custom, so it is never used there.
   */
  readonly canGoNext: boolean;
  readonly onKind: (kind: PickerTabKind) => void;
  readonly onShift: (step: -1 | 1) => void;
}

interface PeriodPickerInput {
  /** The address to read instead of the page's own, as Account details does behind an editor dialog. */
  readonly search?: string | undefined;
  readonly cycleStartDay: number;
  /** Saves the start day; rejects when the write fails (a retrying save counts as kept). */
  readonly onCycleStartDay: (day: number) => Promise<unknown>;
}

/**
 * The shown period, kept in the address (`period`, replacing history), with the picker's dialogs.
 * Until one is picked the page follows today's Month; the Cycle holding today follows today too.
 */
export function usePeriodPicker({
  search,
  cycleStartDay,
  onCycleStartDay,
}: PeriodPickerInput): PeriodPickerState {
  const today = useDeviceToday();
  const [params, setParams] = useSearchParams();
  const dialogs = usePeriodDialogs({
    cycleStartDay,
    onCycleStartDay,
    onCyclePicked: (day) => {
      pick(cycleOf(inView, day));
    },
  });
  const { cycleDay } = dialogs;
  const address = search === undefined ? params : new URLSearchParams(search);
  const stored = periodFromParam(address.get('period'), cycleDay, today);
  const storedKind = stored === null ? null : pickerTabKind(stored.kind);
  const period = stored !== null && storedKind !== null ? stored : periodOf('month', today);
  const kind = storedKind ?? 'month';
  const pick = (next: Period) => {
    setParams(
      (previous) => {
        const updated = new URLSearchParams(previous);
        updated.set('period', periodParam(next, today));
        return updated;
      },
      { replace: true },
    );
  };
  // The date in view: today when the shown period holds it, else the shown period's first day.
  const inView =
    period.from === null || isWithin(today, period.from, period.to) ? today : period.from;

  return {
    period,
    kind,
    label: formatPeriodLabel(period),
    canGoNext: !isCurrentOrLater(period, today),
    ...dialogs,
    onKind: (kind) => {
      if (kind === 'custom') dialogs.onRangeOpen(true);
      else if (kind === 'cycle') pick(cycleOf(inView, cycleDay));
      else pick(periodOf(kind, inView));
    },
    onShift: (step) => {
      pick(shiftPeriod(period, step, cycleDay));
    },
    rangeFrom: period.from ?? today,
    rangeTo: period.to ?? today,
    onRange: (from, to) => {
      applyRange(from, to, pick);
    },
  };
}
