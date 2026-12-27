import { useMemo } from 'react';

import {
  type BreakdownEmpty,
  type BreakdownGrouping,
  type BudgetId,
  type CategoryId,
  type HistoryChart,
  parseWatched,
  serializeWatched,
  type TrajectoryMode,
  type TrajectoryPrior,
  type TrajectoryRange,
} from '@/domain';

import type { DevicePreferenceKey } from '../repositories/device-preferences-repository';
import {
  useDevicePreference,
  useDevicePreferenceChoice as useChoice,
  useSetDevicePreference,
} from './use-device-preference';

type Setter<T> = (next: T) => Promise<void>;

export interface BudgetViewPrefs {
  subcategories: BreakdownGrouping;
  empty: BreakdownEmpty;
  mode: TrajectoryMode;
  prior: TrajectoryPrior;
  range: TrajectoryRange;
  chart: HistoryChart;
  /** Each setter resolves once the choice is saved. */
  set: {
    subcategories: Setter<BreakdownGrouping>;
    empty: Setter<BreakdownEmpty>;
    mode: Setter<TrajectoryMode>;
    prior: Setter<TrajectoryPrior>;
    range: Setter<TrajectoryRange>;
    chart: Setter<HistoryChart>;
  };
}

/** The per-device chart and History view choices; the first-named choice of each pair until set. */
export function useBudgetViewPrefs(): BudgetViewPrefs {
  const [subcategories, setSubcategories] = useChoice('budgetBreakdownSubs', [
    'category',
    'subcategories',
  ]);
  const [empty, setEmpty] = useChoice('budgetBreakdownEmpty', ['hidden', 'shown']);
  const [mode, setMode] = useChoice('budgetTrajectoryMode', ['cumulative', 'daily']);
  const [prior, setPrior] = useChoice('budgetTrajectoryPrior', ['off', 'on']);
  const [range, setRange] = useChoice('budgetTrajectoryRange', ['to-today', 'full']);
  const [chart, setChart] = useChoice('budgetHistoryChart', ['line', 'bar']);
  return {
    subcategories,
    empty,
    mode,
    prior,
    range,
    chart,
    set: {
      subcategories: setSubcategories,
      empty: setEmpty,
      mode: setMode,
      prior: setPrior,
      range: setRange,
      chart: setChart,
    },
  };
}

/** The Categories watched on one Budget, per device; none until set. The setter resolves once saved. */
export function useWatchedCategories(
  budgetId: BudgetId,
): readonly [readonly CategoryId[], (ids: readonly CategoryId[]) => Promise<void>] {
  const key: DevicePreferenceKey = `budgetWatched:${budgetId}`;
  const stored = useDevicePreference(key);
  const set = useSetDevicePreference();
  // Same array while the stored text is unchanged, so consumers can key effects and memos on it.
  const ids = useMemo(() => parseWatched(stored.data ?? null), [stored.data]);
  return [ids, (next) => set.mutateAsync({ key, value: serializeWatched(next) })];
}
