import { deviceNow } from '@/shared/lib/device-clock';
import { createEmitter } from '@/shared/lib/emitter';

export const NOTICE_MS = 30_000;

/** The notices that a save failed: `raise` tells the listeners, at most once per `NOTICE_MS`. */
export function createNotices() {
  const notices = createEmitter();
  let lastNoticeAt: number | null = null;

  return {
    subscribe: notices.subscribe,
    raise(): void {
      const now = deviceNow();
      if (lastNoticeAt !== null && now - lastNoticeAt < NOTICE_MS) return;
      lastNoticeAt = now;
      notices.emit();
    },
    /** The next failure is told at once. */
    reset(): void {
      lastNoticeAt = null;
    },
  };
}
