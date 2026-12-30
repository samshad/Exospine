import { useSyncStatus } from '@/db';
import type { SyncNotice } from '@/domain/sync/status';
import { isQuestion, type SyncQuestion, SyncNoticeSlot, SyncQuestionSlot } from '@/features/sync';
import { startTransition, Suspense, useState } from 'react';
import { NavigationType, useLocation, useNavigate, useNavigationType } from 'react-router';

import { useSavedReload } from '../update/use-saved-reload';

const DATA_BACKUP_PATH = '/settings/data-backup';

/** The first Sync notice, on every page but Data & Backup, which pins them all. */
export function SyncBanner() {
  const { ready, notices } = useSyncStatus();
  const { pathname, key } = useLocation();
  const navigate = useNavigate();
  const move = useNavigationType();
  const { busy, reload } = useSavedReload();
  const [asked, setAsked] = useState<{
    notice: SyncQuestion;
    press: number;
    at: string | null;
  } | null>(null);
  // Back or any other move closes the box, as it closes a page's boxes; it answers nothing.
  // A new press has no page yet, and a replaced entry is the same visit: both take this one.
  if (asked && asked.at !== key) {
    const stays = asked.at === null || move === NavigationType.Replace;
    setAsked(stays ? { ...asked, at: key } : null);
  }
  if (!ready) return null;
  const notice =
    pathname === DATA_BACKUP_PATH ? undefined : notices.find(({ kind }) => kind !== 'safety-saved');
  const answer = (question: SyncNotice) => {
    if (!isQuestion(question)) return;
    // A page on its way is a transition that still shows the old one. As a transition too, the
    // press is drawn with the page it ends on, so that page's arrival does not close the box.
    startTransition(() => {
      setAsked((last) => ({ notice: question, press: (last?.press ?? 0) + 1, at: null }));
    });
  };
  return (
    <>
      {notice && (
        <div role="status">
          <Suspense fallback={null}>
            <SyncNoticeSlot
              key={notice.kind}
              notice={notice}
              onAnswer={answer}
              reload={{ busy, run: reload }}
            />
          </Suspense>
        </div>
      )}
      {asked?.at === key && (
        <Suspense fallback={null}>
          <SyncQuestionSlot
            key={asked.press}
            notice={asked.notice}
            openClearDevice={() => {
              void navigate(DATA_BACKUP_PATH, { state: { openClearDevice: true } });
            }}
          />
        </Suspense>
      )}
    </>
  );
}
