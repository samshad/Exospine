import {
  ALL_BOOKS_SCOPE,
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReport,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { type ReportState, useReportState } from '../hooks/use-report-state';

vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDevicePreference: () => ({ data: undefined, isPending: false }),
  useSetDevicePreference: () => ({ mutate: vi.fn() }),
}));

const COMPARE = { ...DEFAULT_VIEW_SETTINGS, view: 'compare' as const };
const SAVED: SavedReport = {
  id: 'r1' as SavedReportId,
  name: 'Q4 Clinic',
  state: { version: CUSTOM_REPORT_STATE_VERSION, filter: EMPTY_REPORT_FILTER, view: COMPARE },
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
};

const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter initialEntries={[{ pathname: '/reports/custom/r1', search: '', key: 'k1' }]}>
    {children}
  </MemoryRouter>
);

/** Opens the Saved Report by its bare path and keeps every render's state. */
function openBare() {
  const renders: ReportState[] = [];
  const hook = renderHook(
    () => {
      const state = useReportState(ALL_BOOKS_SCOPE, 1, undefined, SAVED);
      renders.push(state);
      return state;
    },
    { wrapper },
  );
  return { ...hook, renders };
}

afterEach(() => {
  sessionStorage.clear();
});

describe('useReportState start gate', () => {
  it('shuts the controls until the start address is drawn, then opens them', async () => {
    const { result, renders } = openBare();
    expect(renders[0]?.editable).toBe(false);
    await waitFor(() => {
      expect(result.current.editable).toBe(true);
    });
  });

  it('applies no view or search change made before the start address is drawn', async () => {
    const { result, renders } = openBare();
    const first = renders[0];
    if (!first) throw new Error('no first render');
    await waitFor(() => {
      expect(result.current.editable).toBe(true);
    });
    act(() => {
      first.changeView({ ...COMPARE, view: 'list' });
      first.change({ ...EMPTY_REPORT_FILTER, search: 'coffee' }, COMPARE);
    });
    expect(result.current.view.view).toBe('compare');
    expect(result.current.filter.search).toBe('');
  });

  it('keeps a search and a view change made once the controls open', async () => {
    const { result } = openBare();
    await waitFor(() => {
      expect(result.current.editable).toBe(true);
    });
    act(() => {
      result.current.change({ ...EMPTY_REPORT_FILTER, search: 'coffee' }, COMPARE);
    });
    act(() => {
      result.current.changeView({ ...COMPARE, view: 'list' });
    });
    await waitFor(() => {
      expect(result.current.view.view).toBe('list');
    });
    expect(result.current.filter.search).toBe('coffee');
  });
});
