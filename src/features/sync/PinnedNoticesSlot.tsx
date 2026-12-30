import type { SyncNotice } from '@/domain/sync/status';

import type { NoticeHandlers } from './hooks/use-notice-buttons';
import { SyncNoticeSlot } from './SyncNoticeSlot';

interface PinnedNoticesSlotProps extends NoticeHandlers {
  readonly notices: readonly SyncNotice[];
}

/** Every Sync notice, pinned in the order given. */
export function PinnedNoticesSlot({ notices, ...handlers }: PinnedNoticesSlotProps) {
  if (notices.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {notices.map((notice) => (
        <div key={notice.kind} className="min-w-0 overflow-hidden rounded-lg">
          <SyncNoticeSlot notice={notice} {...handlers} />
        </div>
      ))}
    </div>
  );
}
