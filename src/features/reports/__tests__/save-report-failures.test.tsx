import {
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReport,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { RetryingSaveError } from '@/shared/lib/retrying-save';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useSaveReport } from '../hooks/use-save-report';
import { useSavedReportActions } from '../hooks/use-saved-report-actions';

const { toast, writes } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  writes: { fail: new Error('x') },
}));
vi.mock('sonner', () => ({ toast }));
vi.mock('@/db', () => {
  const failing = () => ({
    mutateAsync: () => Promise.reject(writes.fail),
    isPending: false,
  });
  return {
    useCreateSavedReport: failing,
    useUpdateSavedReport: failing,
    useRenameSavedReport: failing,
    useSetTaxEnabled: failing,
    useDeleteSavedReport: failing,
    useUndoDeleteSavedReport: failing,
  };
});

const STATE: CustomReportState = {
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: EMPTY_REPORT_FILTER,
  view: DEFAULT_VIEW_SETTINGS,
};
const REPORT: SavedReport = {
  id: 'r1' as SavedReportId,
  name: 'Q4 Clinic',
  state: STATE,
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
};
const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;
const retrying = () => new RetryingSaveError(new Promise<boolean>(() => undefined));

const TAX_REPORT: SavedReport = {
  ...REPORT,
  state: { ...STATE, view: { ...DEFAULT_VIEW_SETTINGS, trendMode: 'tax' } },
};

const actions = (taxOn: boolean, report = REPORT) =>
  renderHook(
    () =>
      useSavedReportActions(
        report,
        STATE,
        true,
        () => undefined,
        () => undefined,
        { onOpen: () => undefined, dialog: null },
        taxOn,
      ),
    { wrapper },
  );

describe.each([
  ['a failed write', () => new Error('disk'), 1],
  ['a retrying write', retrying, 0],
])('Save Report with %s', (_name, error, toasts) => {
  beforeEach(() => {
    toast.error.mockClear();
    writes.fail = error();
  });

  it('toasts only a change that was not kept', async () => {
    const { result } = renderHook(() => useSaveReport(STATE), { wrapper });
    act(() => {
      result.current.onOpen();
    });
    act(() => {
      result.current.dialog?.onName('Q4');
    });
    await act(async () => {
      result.current.dialog?.onSave();
      await Promise.resolve();
    });
    expect(toast.error).toHaveBeenCalledTimes(toasts);
  });

  it('toasts Save Changes only when not kept', async () => {
    const { result } = actions(false);
    await act(async () => {
      result.current?.onSaveChanges();
      await Promise.resolve();
    });
    expect(toast.error).toHaveBeenCalledTimes(toasts);
  });

  it('toasts Rename only when not kept', async () => {
    const { result } = actions(false);
    act(() => {
      result.current?.onRename();
    });
    await act(async () => {
      result.current?.dialog?.onSave();
      await Promise.resolve();
    });
    expect(toast.error).toHaveBeenCalledTimes(toasts);
  });

  it('toasts Turn on Tax only when not kept', async () => {
    const { result } = actions(false, TAX_REPORT);
    await act(async () => {
      result.current?.taxNote?.onTurnOn();
      await Promise.resolve();
    });
    expect(result.current?.taxNote).not.toBeNull();
    expect(toast.error.mock.calls).toEqual(
      toasts === 1 ? [["Couldn't save Tax. Nothing was changed."]] : [],
    );
  });
});
