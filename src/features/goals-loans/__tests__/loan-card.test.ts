import { testLoan } from '@/db/testing';
import type { LoanId } from '@/domain';
import { describe, expect, it } from 'vitest';

import { pinnedOpenLoans } from '../model/loan-card';

const item = (id: string, isPinned: boolean, settled: boolean) => ({
  loan: testLoan({ id: id as LoanId, name: id, isPinned }),
  remaining: 0,
  settled,
});

describe('pinnedOpenLoans', () => {
  it('keeps pinned Loans that are not settled, in the order given', () => {
    const picked = pinnedOpenLoans([
      item('a', true, false),
      item('off', false, false),
      item('paid', true, true),
      item('b', true, false),
    ]);
    expect(picked.map((entry) => entry.loan.name)).toEqual(['a', 'b']);
  });
});
