import { BACKUP_MIME, useSyncActions } from '@/db';
import type { SyncNotice } from '@/domain/sync/status';
import { useWriteOnce } from '@/shared/hooks/use-write-once';
import { downloadTextFile } from '@/shared/lib/download-text-file';
import { guardSecondPress } from '@/shared/lib/second-press';
import { useState } from 'react';
import { toast } from 'sonner';

import { downloadFaultText, type NoticeAction, type NoticeButton } from '../model/sync-notice-view';
import { useSignIn } from './use-sign-in';

/** What the screen that shows a notice does itself. */
export interface NoticeHandlers {
  readonly onAnswer: (notice: SyncNotice) => void;
  /** `busy` while the Reload waits for saves. */
  readonly reload: { readonly busy: boolean; readonly run: () => void };
}

/** Container hook for the buttons of one Sync notice. */
export function useNoticeButtons(
  notice: SyncNotice,
  actions: readonly NoticeAction[],
  { onAnswer, reload }: NoticeHandlers,
): readonly NoticeButton[] {
  const { dismissNotice, downloadSafetyBackup } = useSyncActions();
  const { signInAndWait } = useSignIn();
  const once = useWriteOnce();
  const [running, setRunning] = useState<NoticeAction['kind'] | null>(null);

  const answered = (kind: NoticeAction['kind'], work: () => Promise<unknown>) => {
    void once(() => {
      setRunning(kind);
      return work().finally(() => {
        setRunning(null);
      });
    });
  };

  const download = async (safetyId: string) => {
    const result = await downloadSafetyBackup(safetyId);
    if (result.kind !== 'done') {
      toast.error(downloadFaultText(result.kind));
      return;
    }
    try {
      downloadTextFile(result.filename, result.text, BACKUP_MIME);
    } catch {
      toast.error(downloadFaultText('failed'));
    }
  };

  const press = (action: NoticeAction) => {
    switch (action.kind) {
      case 'answer':
        // The box opens under this press; a second one must not answer it.
        guardSecondPress();
        onAnswer(notice);
        return;
      case 'reload':
        reload.run();
        return;
      case 'sign-in':
        answered(action.kind, signInAndWait);
        return;
      case 'dismiss':
        answered(action.kind, async () => {
          // The notice goes, and what moves up must not take the second press.
          if ((await dismissNotice()).kind === 'done') guardSecondPress();
        });
        return;
      case 'download':
        answered(action.kind, () => download(action.safetyId));
    }
  };

  return actions.map((action) => {
    const busy = action.kind === 'reload' ? reload.busy : running === action.kind;
    return {
      label: action.label,
      busy,
      disabled: busy || running !== null,
      onPress: () => {
        press(action);
      },
    };
  });
}
