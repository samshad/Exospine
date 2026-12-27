import { useAccounts, useReorderAccounts } from '@/db';
import { REORDER_FAILED_TEXT } from '@/shared/lib/common-texts';
import { foldQueryStatus } from '@/shared/lib/load-status';
import { finishReorder, moveTo, orderedItems, sameOrder } from '@/shared/lib/reorder';
import { backgroundKeyOf } from '@/shared/lib/modal-route';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { type ManageAccountsData, opensRowEditor } from '../model/manage-accounts-data';
import { useHeldAccountOrder } from './held-order';

/** Container for Manage & Reorder: holds the order in state, saves it once on Done. */
export function useManageAccounts(background: boolean): ManageAccountsData {
  const accounts = useAccounts();
  const reorder = useReorderAccounts();
  const navigate = useNavigate();
  const location = useLocation();
  const key = background ? backgroundKeyOf(location.state) : location.key;
  const [held, setHeld] = useHeldAccountOrder(key);
  const done = useRef(false);
  const leavingTo = useRef<string | null>(null);
  // Leaving for a row's editor keeps the order for Back; any other leave drops it. Only a
  // recorded leave counts: StrictMode's dev remount has none and must keep the order.
  useEffect(
    () => () => {
      const to = leavingTo.current;
      if (!background && to !== null && !opensRowEditor(to)) setHeld(null);
    },
    [background, setHeld],
  );
  const saved = accounts.data ?? [];
  const shown = orderedItems(saved, held);
  const ids = shown.map((account) => account.id);
  const dirty = !sameOrder(saved, shown);

  const status: ManageAccountsData['status'] = foldQueryStatus([accounts]);

  return {
    status,
    accounts: shown,
    saving: reorder.isPending,
    shouldBlock: ({ nextLocation }) => {
      leavingTo.current = nextLocation.pathname;
      return dirty && !done.current && !opensRowEditor(nextLocation.pathname);
    },
    onMoveTo: (id, index) => {
      setHeld(moveTo(ids, id, index));
    },
    onDone: () => {
      finishReorder({
        saving: reorder.isPending,
        dirty,
        save: (settled) => {
          reorder.mutate({ current: saved, orderedIds: ids }, settled);
        },
        leave: () => {
          done.current = true;
          setHeld(null);
          void navigate('/accounts');
        },
        failedText: REORDER_FAILED_TEXT,
      });
    },
  };
}
