import { OwnPressButton } from '@/components/domain/SteadyButton';
import { Loader2Icon } from 'lucide-react';

import type { NoticeButton } from '../model/sync-notice-view';

interface SyncNoticeLineProps {
  readonly text: string;
  readonly buttons: readonly NoticeButton[];
}

/** One Sync notice: its text and its buttons, stacked at full width when narrow. */
export function SyncNoticeLine({ text, buttons }: SyncNoticeLineProps) {
  return (
    <div className="flex flex-col gap-2 bg-muted px-4 py-2 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3">
      <span className="min-w-0 wrap-anywhere">{text}</span>
      {buttons.map(({ label, busy, disabled, onPress }) => (
        <OwnPressButton
          key={label}
          size="sm"
          variant="outline"
          className="min-h-11 w-full sm:w-auto"
          disabled={disabled}
          aria-busy={busy}
          onClick={onPress}
        >
          {busy && <Loader2Icon className="animate-spin" aria-hidden="true" />}
          {label}
        </OwnPressButton>
      ))}
    </div>
  );
}
