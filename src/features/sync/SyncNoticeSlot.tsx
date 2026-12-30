import type { SyncNotice } from '@/domain/sync/status';

import { SyncNoticeLine } from './components/SyncNoticeLine';
import { type NoticeHandlers, useNoticeButtons } from './hooks/use-notice-buttons';
import { syncNoticeView } from './model/sync-notice-view';

export interface SyncNoticeSlotProps extends NoticeHandlers {
  readonly notice: SyncNotice;
}

/** One Sync notice with what can be done about it; key it by `notice.kind`. */
export function SyncNoticeSlot({ notice, ...handlers }: SyncNoticeSlotProps) {
  const { text, actions } = syncNoticeView(notice);
  const buttons = useNoticeButtons(notice, actions, handlers);
  return <SyncNoticeLine text={text} buttons={buttons} />;
}
