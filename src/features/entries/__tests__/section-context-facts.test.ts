import type { CivilDate } from '@/domain';
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useEditorSections } from '../hooks/use-editor-sections';
import type { LoanSlice } from '../model/sections/loan';
import { UPCOMING_SLICES } from '../model/sections/schedule';
import type { SectionContext, SectionCore } from '../model/sections/section-model';

const loan: LoanSlice = {
  loanId: 'loan-1',
  kind: 'loan-payment',
  stored: null,
  interestText: '',
  interestCategoryId: null,
};

/** The context a section is drawn with: what the sections told each other. */
function toldOf(form: 'entry' | 'transfer', seed: Record<string, unknown> | null) {
  const { result } = renderHook(() =>
    useEditorSections({
      form,
      startEntry: null,
      carry: null,
      seed,
      startCtx: {
        currencyByCode: () => undefined,
        today: '2026-12-01' as CivilDate,
        isCopy: false,
      },
      ctx: { currency: { code: 'CAD' } } as SectionContext,
      unpicked: false,
    }),
  );
  const slots = result.current.shown({ form } as SectionCore, 'new' as never, {
    setDate: () => undefined,
    resolve: null,
  });
  // The Schedule section is on both forms, so it can show the context of either.
  const drawn = Object.values(slots)
    .flat()
    .find((section) => section.id === 'schedule');
  const { loanKind, scheduled } = drawn?.props.ctx ?? {};
  return { loanKind, scheduled };
}

describe('what a section tells the others', () => {
  it('carries the Loan kind and a waiting Schedule to the other sections of an Entry', () => {
    expect(toldOf('entry', { ...UPCOMING_SLICES, loan })).toEqual({
      loanKind: 'loan-payment',
      scheduled: true,
    });
    expect(toldOf('entry', null)).toEqual({ loanKind: null, scheduled: false });
  });

  it('keeps no Loan kind on a Transfer, which has no Loan section', () => {
    expect(toldOf('transfer', { ...UPCOMING_SLICES, loan })).toEqual({
      loanKind: null,
      scheduled: true,
    });
    expect(toldOf('transfer', null)).toEqual({ loanKind: null, scheduled: false });
  });
});
