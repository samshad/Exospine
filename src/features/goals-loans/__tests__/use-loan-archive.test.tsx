import type { Loan } from '@/domain';
import { testLoan } from '@/db/testing/loan-fixture';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useLoanArchive } from '../hooks/use-loan-archive';

const state = vi.hoisted(() => ({
  success: false,
  fault: null as { kind: string } | null,
}));

vi.mock('@/components/domain', () => ({ useDeviceToday: () => '2026-12-12' }));
vi.mock('@/db/loans', () => ({
  useArchiveLoan: () => ({ mutateAsync: vi.fn() }),
  useRestoreLoan: () => ({ mutateAsync: vi.fn() }),
  useLoanFault: () => ({ data: state.fault }),
  useLoan: () => ({ data: undefined }),
  useLoanEditorRows: () => ({
    isSuccess: state.success,
    data: state.success ? { startOn: null, waiting: [] } : undefined,
  }),
}));

const runner = { run: vi.fn(), busy: false };
const loan: Loan = testLoan({ id: 'loan-1' as Loan['id'] });

beforeEach(() => {
  state.success = false;
  state.fault = null;
});

describe('Archive waits for the waiting-Installments read', () => {
  it('holds the button and opens nothing before the read ends', () => {
    const { result } = renderHook(() => useLoanArchive(runner, loan));
    expect(result.current.busy).toBe(true);
    act(() => {
      result.current.toggle();
    });
    expect(result.current.archive.open).toBe(false);
  });

  it('opens the dialog once the read ended', () => {
    state.success = true;
    const { result } = renderHook(() => useLoanArchive(runner, loan));
    expect(result.current.busy).toBe(false);
    act(() => {
      result.current.toggle();
    });
    expect(result.current.archive.open).toBe(true);
  });
});

describe('a Loan with two sets of Installments', () => {
  const press = (over: Partial<Loan>, kind: string) => {
    state.success = true;
    state.fault = { kind };
    const { result } = renderHook(() => useLoanArchive(runner, { ...loan, ...over }));
    act(() => {
      result.current.toggle();
    });
    return result.current;
  };

  it('does nothing on Archive while it is not offered', () => {
    const doubled = press({}, 'doubled');
    expect(doubled.offered).toBe(false);
    expect(doubled.archive.open).toBe(false);
  });

  it('archives a Loan with another fault as before', () => {
    const mixed = press({}, 'mixed');
    expect(mixed.offered).toBe(true);
    expect(mixed.archive.open).toBe(true);
  });

  it('still restores an archived one', () => {
    const archived = press({ isArchived: true, archivedInstallmentCount: 4 }, 'doubled');
    expect(archived.offered).toBe(true);
    expect(archived.restore.open).toBe(true);
  });

  it('closes an open question when the fault is found late', () => {
    state.success = true;
    const { result, rerender } = renderHook(() => useLoanArchive(runner, loan));
    act(() => {
      result.current.toggle();
    });
    expect(result.current.archive.open).toBe(true);
    state.fault = { kind: 'doubled' };
    rerender();
    expect(result.current.archive.open).toBe(false);
  });
});
