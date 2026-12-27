import { type CivilDate, type MinorUnits } from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildLoan, loanFormErrors } from '../model/loan-editor';
import { openedLoan } from './loan-editor-fixtures';

const MARCH_1 = '2026-03-01' as CivilDate;

describe('the Start date after a later "Borrow more" row (#710)', () => {
  it.each([
    ['borrowed', 'Pick a start date on or before Mar 1, 2026, when you borrowed more.'],
    ['lent', 'Pick a start date on or before Mar 1, 2026, when you lent more.'],
  ] as const)('says it at the field of a %s Loan', (direction, text) => {
    const { form, ctx } = openedLoan({ direction, principal: 100000 as MinorUnits });
    const built = buildLoan(
      { ...form, startDate: '2026-03-02' as CivilDate },
      { ...ctx, storedStartOn: '2026-01-10' as CivilDate, storedMoreOn: MARCH_1 },
    );
    const errors = loanFormErrors(built.problems, new Set(), built.form, null, 0, {
      'start-after-more': built.moreText,
    });
    expect(errors.start).toBe(text);
  });
});
