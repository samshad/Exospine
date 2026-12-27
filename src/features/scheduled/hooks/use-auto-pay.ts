import { useDeviceTick } from '@/components/domain';
import { runHolds } from '@/components/domain/held-entries';
import { GOAL_STOPPED_TEXT } from '@/components/domain/resolution-toast';
import { useAutoPayRun } from '@/db';
import type { CivilDate } from '@/domain';
import { RefusedSaveError } from '@/shared/lib/refused-save';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';

import { AUTO_PAY_FAILED_TEXT, autoPaidText } from '../model/auto-pay-texts';

/**
 * Runs auto-pay at app open, when the date changes (local midnight or a new zone) and when the tab
 * comes back (Q3). `useDeviceTick` also ticks at each hourly re-check before midnight, which must not
 * start a run, so a tick only runs when the date is new or the tab was just shown again. One run at a
 * time: a trigger that arrives during a run waits for it and runs after.
 */
export function useAutoPay(): void {
  const { tick, today } = useDeviceTick();
  const { mutateAsync } = useAutoPayRun();
  const mutate = useRef(mutateAsync);
  const lastDay = useRef<CivilDate | null>(null);
  const shown = useRef(false);
  const running = useRef(false);
  const queued = useRef<CivilDate | null>(null);

  useEffect(() => {
    mutate.current = mutateAsync;
  });

  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === 'visible') shown.current = true;
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    const wanted = lastDay.current !== today || shown.current;
    shown.current = false;
    if (!wanted) return;
    lastDay.current = today;
    if (running.current) {
      queued.current = today;
      return;
    }
    void drain(today);

    async function drain(first: CivilDate) {
      running.current = true;
      let day: CivilDate | null = first;
      while (day !== null) {
        queued.current = null;
        try {
          const { paid, goalStops } = await mutate.current({
            today: day,
            held: runHolds,
          });
          if (paid > 0) {
            // Owner text 25, once for one Goal or several.
            toast(
              goalStops > 0 ? `${autoPaidText(paid)} ${GOAL_STOPPED_TEXT}` : autoPaidText(paid),
            );
          }
        } catch (error) {
          // The Save Tracker keeps and retries any other failed write and shows its banner.
          if (error instanceof RefusedSaveError) toastIfNotKept(error, AUTO_PAY_FAILED_TEXT);
        }
        day = queued.current;
      }
      running.current = false;
    }
  }, [tick, today]);
}
