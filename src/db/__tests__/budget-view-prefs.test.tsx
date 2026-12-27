import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { parseBudgetId, parseCategoryId, serializeWatched } from '@/domain';

import { useBudgetViewPrefs, useWatchedCategories } from '../budgets';
import { setDevicePreferenceStatement } from '../repositories/device-preferences-repository';
import { openBinDatabase as openDatabase, writeBin as write } from '../testing/bin-fixture';
import { wrapperFor } from '../testing/query-wrapper';

const idOf = (text: string) => {
  const parsed = parseCategoryId(text);
  if (!parsed.ok) throw new Error('bad id');
  return parsed.value;
};

describe('useBudgetViewPrefs (stories 98, 100, 101)', () => {
  it('reads the first-named choice of each pair until a choice is saved', async () => {
    const database = await openDatabase();
    const { result } = renderHook(() => useBudgetViewPrefs(), { wrapper: wrapperFor(database) });
    const { set: _set, ...values } = result.current;
    expect(values).toEqual({
      subcategories: 'category',
      empty: 'hidden',
      mode: 'cumulative',
      prior: 'off',
      range: 'to-today',
      chart: 'line',
    });
    await act(async () => {
      await result.current.set.mode('daily');
      await result.current.set.chart('bar');
    });
    await waitFor(() => {
      expect(result.current.mode).toBe('daily');
      expect(result.current.chart).toBe('bar');
    });
    expect(result.current.range).toBe('to-today');
  });

  it('reads an unknown stored value as the default', async () => {
    const database = await openDatabase();
    await write(database, [
      setDevicePreferenceStatement('budgetTrajectoryRange', 'weird'),
      setDevicePreferenceStatement('budgetTrajectoryMode', 'daily'),
    ]);
    const { result } = renderHook(() => useBudgetViewPrefs(), { wrapper: wrapperFor(database) });
    await waitFor(() => {
      expect(result.current.mode).toBe('daily');
    });
    expect(result.current.range).toBe('to-today');
  });
});

describe('useWatchedCategories (story 105)', () => {
  it('keeps one list per Budget', async () => {
    const database = await openDatabase();
    const a = parseBudgetId('11111111-1111-4111-8111-111111111111');
    const b = parseBudgetId('22222222-2222-4222-8222-222222222222');
    if (!a.ok || !b.ok) throw new Error('bad id');
    const other = idOf('44444444-4444-4444-8444-444444444444');
    await write(database, [
      setDevicePreferenceStatement(`budgetWatched:${b.value}`, serializeWatched([other])),
    ]);
    const first = renderHook(() => useWatchedCategories(a.value), {
      wrapper: wrapperFor(database),
    });
    const second = renderHook(() => useWatchedCategories(b.value), {
      wrapper: wrapperFor(database),
    });
    await waitFor(() => {
      expect(second.result.current[0]).toEqual([other]);
    });
    expect(first.result.current[0]).toEqual([]);
    const shown = second.result.current[0];
    second.rerender();
    expect(second.result.current[0]).toBe(shown);
    const id = idOf('33333333-3333-4333-8333-333333333333');
    await act(async () => {
      await first.result.current[1]([id]);
    });
    await waitFor(() => {
      expect(first.result.current[0]).toEqual([id]);
    });
    expect(second.result.current[0]).toEqual([other]);
  });
});
