import { useFormatting } from '@/components/domain';
import { useLastContribution } from '@/db/goals';
import type { Goal } from '@/domain';
import { holdEntryAmount } from '@/shared/lib/entry-amount';
import { modalState } from '@/shared/lib/modal-route';
import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router';

import {
  type DepositChip,
  depositChips,
  quickDepositPath,
  type QuickDepositsData,
} from '../model/quick-deposit';

/**
 * A Goal's quick deposits: its chips in the Goal currency's units, and `open`, which opens the New
 * Entry editor over this page. `ready` is false until the last Contribution has been read, so a
 * chip never opens a Transfer for want of a read that is still on its way.
 */
export function useQuickDeposit(goal: Pick<Goal, 'id' | 'currency'>): QuickDepositsData {
  const last = useLastContribution(goal.id);
  const { findCurrency } = useFormatting();
  const navigate = useNavigate();
  const location = useLocation();
  const { exponent } = findCurrency(goal.currency);
  const chips = useMemo(() => depositChips(exponent), [exponent]);
  return {
    chips,
    ready: last.isSuccess || last.isError,
    open: (chip: DepositChip) => {
      void navigate(quickDepositPath(goal, last.data ?? null), {
        state: { ...modalState(location), ...holdEntryAmount(chip.amountMinor) },
      });
    },
  };
}
