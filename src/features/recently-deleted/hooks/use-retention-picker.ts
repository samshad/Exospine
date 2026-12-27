import { errorMessage, useApplyRetention, useRecentlyDeleted } from '@/db';
import { parseRetention, type RetentionDays, removedByShortening, utcMillis } from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { useRef, useState } from 'react';

import type { RetentionPickerState } from '../model/retention-picker';
import { retentionFailedText } from '../model/retention-texts';

/** Container for "Keep for": saves at once, or asks first when a shorter value would delete items. */
export function useRetentionPicker(days: RetentionDays): RetentionPickerState {
  const items = useRecentlyDeleted(days).data ?? [];
  const apply = useApplyRetention();
  const [pending, setPending] = useState<RetentionPickerState['pending']>(null);
  // One write at a time: a change picked while a save runs is ignored (the select shows the saved value).
  const inFlight = useRef(false);

  const save = (next: RetentionDays) => {
    setPending(null);
    inFlight.current = true;
    apply
      .mutateAsync(next)
      .catch((error: unknown) => {
        toastIfNotKept(error, retentionFailedText(errorMessage(error)));
      })
      .finally(() => {
        inFlight.current = false;
      });
  };

  return {
    days,
    pending,
    busy: apply.isPending,
    onChange: (raw) => {
      const next = parseRetention(raw);
      if (inFlight.current || next === days) return;
      const removed = removedByShortening(items, days, next, utcMillis(deviceNow())).length;
      if (next < days && removed > 0) setPending({ days: next, removed });
      else save(next);
    },
    onConfirm: () => {
      if (pending !== null && !inFlight.current) save(pending.days);
    },
    onCancel: () => {
      setPending(null);
    },
  };
}
